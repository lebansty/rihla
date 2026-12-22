import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import 'config.dart';
import 'session.dart';

/// An error to show the user. [message] is the server's plain sentence.
class ApiException implements Exception {
  ApiException(this.message, {this.status = 0, this.code});
  final String message;
  final int status;
  final String? code;
  @override
  String toString() => message;
}

/// Thrown when the live site password is missing or wrong (Caddy answers 401 with WWW-Authenticate).
class SiteAccessRequired extends ApiException {
  SiteAccessRequired() : super('Enter the site access details to continue.', status: 401, code: 'SITE_ACCESS');
}

/// Talks to the Rihla server. Every call sends `X-Rihla-Client: mobile`, the session as `X-Rihla-Token`
/// and, for the live site, the site password as basic auth.
class Api {
  Api._();
  static final Api instance = Api._();
  final http.Client _client = http.Client();

  /// Called when the server says the session is gone (401 from Rihla itself).
  void Function()? onSessionExpired;
  void Function()? onSiteAccessRequired;

  Uri uri(String path, [Map<String, String>? query]) {
    final u = Uri.parse('${Config.apiBase}$path');
    return query == null ? u : u.replace(queryParameters: {...u.queryParameters, ...query});
  }

  /// Headers for any request, including images loaded with Image.network.
  Map<String, String> get headers {
    final s = Session.instance;
    return {
      'X-Rihla-Client': 'mobile',
      'Accept': 'application/json',
      if (s.token != null) 'X-Rihla-Token': s.token!,
      if (s.hasSiteAccess) 'Authorization': 'Basic ${base64Encode(utf8.encode('${s.siteUser}:${s.sitePass}'))}',
    };
  }

  Future<dynamic> get(String path, [Map<String, String>? query]) => _send(() => _client.get(uri(path, query), headers: headers));

  /// Actions (POST/PATCH/DELETE) wait at least [Config.minActionMs] so the spinner is always seen.
  Future<dynamic> post(String path, [Object? body]) => _action(() => _client.post(uri(path), headers: _json, body: jsonEncode(body ?? {})));
  Future<dynamic> patch(String path, [Object? body]) => _action(() => _client.patch(uri(path), headers: _json, body: jsonEncode(body ?? {})));
  Future<dynamic> delete(String path, [Map<String, String>? query]) => _action(() => _client.delete(uri(path, query), headers: headers));

  /// Multipart upload: [files] maps a field name to a local file path.
  Future<dynamic> multipart(String path, Map<String, String> fields, Map<String, String> files) => _action(() async {
        final req = http.MultipartRequest('POST', uri(path))
          ..headers.addAll(headers)
          ..fields.addAll(fields);
        for (final e in files.entries) {
          req.files.add(await http.MultipartFile.fromPath(e.key, e.value, contentType: _mediaType(e.value)));
        }
        return http.Response.fromStream(await _client.send(req));
      });

  Map<String, String> get _json => {...headers, 'Content-Type': 'application/json'};

  Future<dynamic> _action(Future<http.Response> Function() call) async {
    final started = DateTime.now();
    try {
      return await _send(call);
    } finally {
      final left = Config.minActionMs - DateTime.now().difference(started).inMilliseconds;
      if (left > 0) await Future<void>.delayed(Duration(milliseconds: left));
    }
  }

  Future<dynamic> _send(Future<http.Response> Function() call) async {
    http.Response res;
    try {
      res = await call().timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw ApiException('The server took too long to answer. Check your connection and try again.');
    } on SocketException {
      throw ApiException('Network problem. Check your connection and try again.');
    } on http.ClientException {
      throw ApiException('Network problem. Check your connection and try again.');
    }
    dynamic body;
    if (res.body.isNotEmpty && (res.headers['content-type'] ?? '').contains('json')) {
      try {
        body = jsonDecode(utf8.decode(res.bodyBytes));
      } catch (_) {
        body = null;
      }
    }
    if (res.statusCode >= 200 && res.statusCode < 300) return body;

    if (res.statusCode == 401 && res.headers.containsKey('www-authenticate')) {
      onSiteAccessRequired?.call();
      throw SiteAccessRequired();
    }
    final msg = body is Map && body['error'] is String ? body['error'] as String : 'Something went wrong (${res.statusCode}). Please try again.';
    final code = body is Map ? body['code'] as String? : null;
    if (res.statusCode == 401 && Session.instance.loggedIn) onSessionExpired?.call();
    throw ApiException(msg, status: res.statusCode, code: code);
  }
}

/// The server checks the file type, so send the right one.
MediaType _mediaType(String path) {
  final dot = path.lastIndexOf('.');
  final ext = dot < 0 ? '' : path.substring(dot + 1).toLowerCase();
  return switch (ext) {
    'png' => MediaType('image', 'png'),
    'pdf' => MediaType('application', 'pdf'),
    'webp' => MediaType('image', 'webp'),
    _ => MediaType('image', 'jpeg'),
  };
}
