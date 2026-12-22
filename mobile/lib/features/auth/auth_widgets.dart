import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';

/// Country code + mobile number. [value] is E.164, or '' while incomplete.
class PhoneField extends StatefulWidget {
  const PhoneField({super.key, required this.onChanged, this.label, this.initialDial = '+91'});
  final ValueChanged<String> onChanged;
  final String? label;
  final String initialDial;
  @override
  State<PhoneField> createState() => _PhoneFieldState();
}

class _PhoneFieldState extends State<PhoneField> {
  late Dial _dial = dials.firstWhere((d) => d.code == widget.initialDial, orElse: () => dials.first);
  final _ctl = TextEditingController();

  void _emit() {
    final digits = _ctl.text.replaceAll(RegExp(r'\D'), '').replaceFirst(RegExp('^0'), '');
    widget.onChanged(digits.length == _dial.digits ? joinPhone(_dial.code, digits) : '');
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Row(children: [
        Container(
          height: 54,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          decoration: BoxDecoration(color: Theme.of(context).inputDecorationTheme.fillColor, borderRadius: BorderRadius.circular(12), border: Border.all(color: context.rc.border)),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<Dial>(
              value: _dial,
              items: [for (final d in dials) DropdownMenuItem(value: d, child: Text('${d.flag} ${d.code}'))],
              onChanged: (d) => setState(() {
                _dial = d!;
                _emit();
              }),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: TextField(
            controller: _ctl,
            keyboardType: TextInputType.phone,
            autofillHints: const [AutofillHints.telephoneNumberNational],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(_dial.digits + 1)],
            decoration: InputDecoration(labelText: widget.label ?? t(context, 'phone'), hintText: _dial.code == '+91' ? '98765 43210' : '50 123 4567'),
            onChanged: (_) => _emit(),
          ),
        ),
      ]),
    );
  }
}

/// Asks the server for a code. Returns the masked email the code went to, or null (phone / SMS log).
Future<String?> requestOtp(String phone, String purpose, {String? email}) async {
  final r = await Api.instance.post('/api/auth/otp', {'phone': phone, 'purpose': purpose, if (email != null && email.isNotEmpty) 'email': email});
  return (r as Map)['sentTo'] as String?;
}

/// Stores the session the server returned (`{token, role}`), which switches the app to the role's home.
Future<void> startSession(BuildContext context, dynamic res) async {
  final m = res as Map;
  final token = m['token'] as String?;
  final role = m['role'] as String?;
  if (token == null || role == null) throw ApiException('The server did not start a session. Update the app and try again.');
  if (role != 'DRIVER' && role != 'AGENCY') throw ApiException('This app is for drivers and agencies. Use the website for admin and lender accounts.');
  await Session.instance.signIn(token, role);
  if (context.mounted) Navigator.of(context).popUntil((r) => r.isFirst);
}

/// The 6-digit code step shared by login and sign-up.
class OtpStep extends StatefulWidget {
  const OtpStep({super.key, required this.sentTo, required this.onVerify, required this.onResend, required this.successMessage, this.verifyLabel});
  final String? sentTo;
  final Future<Object?> Function(String code) onVerify;
  final Future<void> Function() onResend;
  final String successMessage;
  final String? verifyLabel;
  @override
  State<OtpStep> createState() => _OtpStepState();
}

class _OtpStepState extends State<OtpStep> {
  String _code = '';
  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(t(context, 'enterCode'), style: heading(context, size: 20)),
      const SizedBox(height: 6),
      Text(widget.sentTo != null ? '${t(context, 'codeSentEmail')} ${widget.sentTo}' : t(context, 'codeSentPhone'), style: TextStyle(color: context.rc.text)),
      const SizedBox(height: 20),
      OtpField(length: 6, onChanged: (v) => setState(() => _code = v)),
      const SizedBox(height: 20),
      ActionButton(label: widget.verifyLabel ?? t(context, 'verify'), enabled: _code.length == 6, success: widget.successMessage, onPressed: () => widget.onVerify(_code)),
      const SizedBox(height: 8),
      TextButton(
        onPressed: () async {
          try {
            await widget.onResend();
            toast('New code sent');
          } catch (e) {
            toast(errorText(e), error: true);
          }
        },
        child: Text(t(context, 'resend')),
      ),
    ]);
  }
}

/// Pick a document photo (camera or gallery). Shows a thumbnail once chosen.
class DocPicker extends StatelessWidget {
  const DocPicker({super.key, required this.label, required this.path, required this.onPicked});
  final String label;
  final String? path;
  final ValueChanged<String> onPicked;

  static Future<String?> pick(BuildContext context) async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Wrap(children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Take a photo'), onTap: () => Navigator.pop(ctx, ImageSource.camera)),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Choose from gallery'), onTap: () => Navigator.pop(ctx, ImageSource.gallery)),
        ]),
      ),
    );
    if (source == null) return null;
    final f = await ImagePicker().pickImage(source: source, maxWidth: 2000, imageQuality: 80);
    return f?.path;
  }

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    final done = path != null;
    return AppCard(
      padding: const EdgeInsets.all(12),
      onTap: () async {
        final p = await pick(context);
        if (p != null) onPicked(p);
      },
      child: Row(children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(10),
          child: Container(
            width: 56,
            height: 56,
            color: c.tint,
            child: done ? Image.file(File(path!), fit: BoxFit.cover) : Icon(Icons.upload_file_rounded, color: c.accent),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: TextStyle(fontWeight: FontWeight.w600, color: c.heading)),
            Text(done ? 'Added · tap to replace' : 'Tap to take a photo or pick one', style: TextStyle(fontSize: 12, color: done ? RC.success : c.muted)),
          ]),
        ),
        Icon(done ? Icons.check_circle : Icons.add_a_photo_outlined, color: done ? RC.success : c.muted),
      ]),
    );
  }
}

/// Little "Step 2 of 4" bar for the sign-up flows.
class StepBar extends StatelessWidget {
  const StepBar({super.key, required this.step, required this.total});
  final int step, total;
  @override
  Widget build(BuildContext context) => Row(children: [
        for (var i = 0; i < total; i++) ...[
          if (i > 0) const SizedBox(width: 6),
          Expanded(child: Container(height: 4, decoration: BoxDecoration(color: i <= step ? context.rc.accent : context.rc.border, borderRadius: BorderRadius.circular(4)))),
        ],
      ]);
}
