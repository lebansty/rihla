import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/clearing_agents.dart';
import '../../ui/reviews.dart';
import '../../ui/route_map.dart';
import '../../ui/widgets.dart';
import '../auth/auth_widgets.dart';
import '../../ui/trip_widgets.dart';

/// The driver's trip: go to pickup → code + photo → start → drop → POD + code → paid.
/// While the trip is on the road the phone sends its GPS position every 15 s (only while this screen is open).
class TripScreen extends StatefulWidget {
  const TripScreen({super.key, required this.tripId});
  final String tripId;
  @override
  State<TripScreen> createState() => _TripScreenState();
}

class _TripScreenState extends State<TripScreen> {
  Map? _trip;
  Map? _view; // the whole /api/trips/{id} answer: reviews and the agency's rating
  List _docs = [];
  Object? _error;
  String _otp = '';
  Timer? _pinger;
  String? _gpsProblem;
  DateTime? _lastPing;
  LatLng? _me; // last GPS fix, shown as the truck on the map
  // Positions not sent yet (no signal): sent with the next ping, so the agency's trail has no gaps.
  final List<Map<String, Object?>> _unsent = [];
  int _failures = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _pinger?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await Api.instance.get('/api/trips/${widget.tripId}') as Map;
      if (!mounted) return;
      setState(() {
        _trip = r['trip'] as Map;
        _view = r;
        _docs = (r['documents'] as List?) ?? [];
        _error = null;
      });
      _syncPinger();
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  String get _status => _trip?['status'] as String? ?? '';
  // Same statuses the server accepts pings in (MOVING_STATUSES in trips/stateMachine.ts).
  bool get _onRoad => ['AT_PICKUP', 'IN_TRANSIT', 'AT_DROP'].contains(_status);

  void _syncPinger() {
    if (_onRoad && _pinger == null) {
      _ping();
      _pinger = Timer.periodic(Config.pingEvery, (_) => _ping());
    } else if (!_onRoad && _pinger != null) {
      _pinger!.cancel();
      _pinger = null;
    }
  }

  bool _pinging = false;

  Future<void> _ping() async {
    if (_pinging) return; // a slow ping is still running; don't send the same positions twice
    _pinging = true;
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        setState(() => _gpsProblem = 'Turn on location so the agency can follow the trip.');
        return;
      }
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        setState(() => _gpsProblem = 'Allow location for Rihla so the agency can follow the trip.');
        return;
      }
      // The phone's own GPS (LocationManager): no Google "location accuracy" popup on every ping.
      final settings = AndroidSettings(accuracy: LocationAccuracy.high, forceLocationManager: true, timeLimit: Duration(seconds: 12));
      Position? p;
      try {
        p = await Geolocator.getCurrentPosition(locationSettings: settings);
      } on TimeoutException {
        p = await Geolocator.getLastKnownPosition(forceAndroidLocationManager: true);
      }
      if (p == null) {
        if (mounted) setState(() => _gpsProblem = 'Waiting for a GPS signal. Keep the phone where it can see the sky.');
        return;
      }
      if (mounted) setState(() => _me = LatLng(p!.latitude, p.longitude));
      _unsent.add({'lat': p.latitude, 'lng': p.longitude, 'accuracy': p.accuracy, 'speed': p.speed, 'heading': p.heading, 'recordedAt': DateTime.now().toUtc().toIso8601String()});
      if (_unsent.length > 400) _unsent.removeRange(0, _unsent.length - 400);
      final batch = List.of(_unsent);
      await Api.instance.post('/api/trips/${widget.tripId}/pings', {'pings': batch});
      _unsent.removeRange(0, batch.length);
      _failures = 0;
      if (mounted) {
        setState(() {
          _gpsProblem = null;
          _lastPing = DateTime.now();
        });
      }
    } on ApiException catch (e) {
      if (e.status == 409) _unsent.clear(); // trip no longer on the road
      // One missed ping is normal on the highway; say something only when it keeps failing.
      _failures++;
      if (mounted && (e.status != 0 || _failures >= 3)) {
        setState(() => _gpsProblem = e.status != 0 ? e.message : 'No signal. Your location is saved and sent when the network is back.');
      }
    } catch (_) {
      // Missed pings are fine; the next one catches up.
    } finally {
      _pinging = false;
    }
  }

  Future<Object?> _action(String action, [Map<String, Object?> extra = const {}]) async {
    await Api.instance.post('/api/trips/${widget.tripId}/action', {'action': action, ...extra});
    _otp = '';
    await _load();
    return true;
  }

  Future<Object?> _photo(String kind) async {
    final path = await DocPicker.pick(context);
    if (path == null) return false;
    await Api.instance.multipart('/api/trips/${widget.tripId}/photos', {'kind': kind}, {'file': path});
    await _load();
    return true;
  }

  List _docsOf(String kind) => _docs.where((d) => (d as Map)['kind'] == kind).toList();

  @override
  Widget build(BuildContext context) {
    final trip = _trip;
    if (trip == null) {
      return RihlaPage(
        title: t(context, 'trip'),
        body: _error == null ? const LoadingList() : ErrorState(message: errorText(_error!), onRetry: _load),
      );
    }
    final load = trip['load'] as Map;
    final cur = load['currency'] as String?;
    final payout = ((trip['payouts'] as List?) ?? []).cast<Map>().firstOrNull;
    final agents = (((load['agency'] as Map?)?['clearingAgents'] as List?) ?? []).cast<Map>();
    return RihlaPage(
      title: t(context, 'trip'),
      subtitle: '${(load['pickupAddress'] as String).split(',').first} → ${(load['dropAddress'] as String).split(',').first}',
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [
            StatusChip(tripStatus, _status),
            const Spacer(),
            Text(money(trip['priceMinor'] as num?, cur), style: heading(context, size: 22, weight: FontWeight.w800)),
          ]),
          const SizedBox(height: 12),
          TripProgress(status: _status),
          const SizedBox(height: 12),
          RouteMap(load: load, truck: _onRoad ? _me : null),
          if (_onRoad) ...[
            const SizedBox(height: 10),
            _gpsProblem != null
                ? Banner2(text: _gpsProblem!, color: RC.warning, icon: Icons.location_off_outlined)
                : Row(children: [
                    const Icon(Icons.my_location, size: 16, color: RC.success),
                    const SizedBox(width: 6),
                    Expanded(child: Text(_lastPing == null ? 'Finding your location…' : '${t(context, 'sharingLocation')} · last ${timeAgo(_lastPing!.toIso8601String())}', style: TextStyle(fontSize: 12, color: context.rc.text))),
                  ]),
          ],
          const SizedBox(height: 16),
          ..._stepCard(context, trip, load),
          if (payout != null) ...[
            const SizedBox(height: 16),
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [Expanded(child: Text('Your payment', style: heading(context, size: 16))), const SimulatedPill()]),
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: Text(money(payout['amountMinor'] as num?, payout['currency'] as String?), style: heading(context, size: 20))),
                  StatusChip(payoutStatus, payout['status'] as String?),
                ]),
                const SizedBox(height: 4),
                Text(payout['status'] == 'PAID' ? 'Paid by Rihla on ${dateTime(payout['paidAt'])}' : 'Rihla is sending your payment…', style: TextStyle(color: context.rc.muted)),
              ]),
            ),
          ],
          if (_view?['reviews'] != null && ((_view!['reviews'] as Map)['canReview'] == true || (_view!['reviews'] as Map)['mine'] != null || (_view!['reviews'] as Map)['theirs'] != null)) ...[
            const SizedBox(height: 16),
            TripReviewCard(key: ValueKey('review-${((_view!['reviews'] as Map)['mine'] as Map?)?['updatedAt']}'), tripId: widget.tripId, reviews: _view!['reviews'] as Map, title: t(context, 'rateAgency'), onSaved: _load),
          ],
          if (agents.isNotEmpty && !['CANCELLED', 'CLOSED'].contains(_status)) ...[
            SectionTitle(t(context, 'clearingAgents')),
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('The agency\'s customs clearing agents. Tap to call for border or port paperwork.', style: TextStyle(fontSize: 13, color: context.rc.muted)),
                for (final a in agents) AgentTile(agent: a.cast<String, Object?>(), call: true),
              ]),
            ),
          ],
          SectionTitle('Trip details'),
          AppCard(
            child: Column(children: [
              InfoRow('Agency', (load['agency'] as Map?)?['name'] as String? ?? '—'),
              Align(alignment: AlignmentDirectional.centerEnd, child: RatingBadge(rating: _view?['agencyRating'] as Map?)),
              InfoRow('Goods', '${load['goodsType']} · ${load['weightTonnes']} t'),
              if (cargoText(load) != null) InfoRow(t(context, 'cargoSize'), cargoText(load)!),
              InfoRow('Pickup window', '${dateTime(load['pickupWindowStart'])} – ${dateTime(load['pickupWindowEnd'])}'),
              InfoRow('Distance', '${km(load['distanceMeters'] as num?)} · ${duration(load['durationSeconds'] as num?)}'),
              InfoRow('Agreed price', money(trip['priceMinor'] as num?, cur), bold: true),
            ]),
          ),
          SectionTitle('Timeline'),
          TripTimeline(events: (trip['events'] as List?) ?? []),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }

  List<Widget> _stepCard(BuildContext context, Map trip, Map load) {
    final pickupPhotos = _docsOf('PICKUP_PHOTO');
    final pods = _docsOf('POD');
    final pickupVerified = trip['pickupVerifiedAt'] != null;
    final codeNeeded = load['deliveryOtpRequired'] != false;
    double lat(String k) => asDouble(load[k]);
    switch (_status) {
      case 'ACCEPTED':
        return [
          StepCard(n: 1, title: t(context, 'goToPickup'), sub: load['pickupAddress'] as String?, children: [
            OutlinedButton.icon(onPressed: () => navigateTo(lat('pickupLat'), lat('pickupLng')), icon: const Icon(Icons.navigation_outlined), label: Text(t(context, 'navigate'))),
            const SizedBox(height: 10),
            ActionButton(label: t(context, 'arrivedPickup'), icon: Icons.place, success: 'Arrived at pickup', onPressed: () => _action('ARRIVE_PICKUP')),
          ]),
        ];
      case 'AT_PICKUP':
        return [
          StepCard(n: 2, title: 'Loading', sub: load['pickupAddress'] as String?, children: [
            if (!pickupVerified) ...[
              Text(t(context, 'pickupCode'), style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading)),
              const SizedBox(height: 8),
              OtpField(length: 4, autofocus: false, onChanged: (v) => setState(() => _otp = v)),
              const SizedBox(height: 12),
              ActionButton(label: t(context, 'verifyPickup'), icon: Icons.verified_outlined, enabled: _otp.length == 4, success: 'Pickup verified · add a photo next', onPressed: () => _action('VERIFY_PICKUP', {'otp': _otp})),
            ] else
              const Banner2(text: 'Pickup code verified. Goods loaded.', color: RC.success, icon: Icons.check_circle_outline),
            const SizedBox(height: 14),
            PhotoRow(label: t(context, 'pickupPhoto'), docs: pickupPhotos),
            const SizedBox(height: 10),
            ActionButton(label: pickupPhotos.isEmpty ? t(context, 'takePhoto') : 'Add another photo', kind: BtnKind.outline, icon: Icons.photo_camera_outlined, success: 'Photo uploaded', onPressed: () => _photo('PICKUP_PHOTO')),
            if (pickupVerified) ...[
              const SizedBox(height: 10),
              ActionButton(label: t(context, 'startTrip'), icon: Icons.play_arrow_rounded, enabled: pickupPhotos.isNotEmpty, success: 'Trip started · drive safe', onPressed: () => _action('START')),
              if (pickupPhotos.isEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Upload at least one photo to start.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: context.rc.muted))),
            ],
          ]),
        ];
      case 'IN_TRANSIT':
        return [
          StepCard(n: 3, title: t(context, 'onTheWay'), sub: load['dropAddress'] as String?, children: [
            OutlinedButton.icon(onPressed: () => navigateTo(lat('dropLat'), lat('dropLng')), icon: const Icon(Icons.navigation_outlined), label: Text(t(context, 'navigate'))),
            const SizedBox(height: 10),
            ActionButton(label: t(context, 'arrivedDrop'), icon: Icons.flag, success: 'Arrived at drop', onPressed: () => _action('ARRIVE_DROP')),
          ]),
        ];
      case 'AT_DROP':
        return [
          StepCard(n: 4, title: t(context, 'deliver'), sub: load['dropAddress'] as String?, children: [
            PhotoRow(label: t(context, 'pod'), docs: pods),
            const SizedBox(height: 10),
            ActionButton(label: pods.isEmpty ? 'Photo of signed delivery note' : 'Add another photo', kind: BtnKind.outline, icon: Icons.photo_camera_outlined, success: 'Proof of delivery uploaded', onPressed: () => _photo('POD')),
            const SizedBox(height: 14),
            if (codeNeeded) ...[
              Text(t(context, 'deliveryCode'), style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading)),
              const SizedBox(height: 8),
              OtpField(length: 4, autofocus: false, onChanged: (v) => setState(() => _otp = v)),
            ] else
              const Banner2(text: 'No delivery code is needed for this load. Upload the signed delivery note, then complete delivery.', icon: Icons.fact_check_outlined),
            const SizedBox(height: 12),
            ActionButton(
              label: t(context, 'completeDelivery'),
              icon: Icons.verified,
              enabled: (!codeNeeded || _otp.length == 4) && pods.isNotEmpty,
              success: 'Delivered · Rihla pays you after confirmation',
              onPressed: () => codeNeeded ? _action('VERIFY_DELIVERY', {'otp': _otp}) : _action('VERIFY_DELIVERY'),
            ),
            if (pods.isEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Upload the signed delivery note first.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: context.rc.muted))),
          ]),
        ];
      case 'DELIVERED' || 'POD_VERIFIED' || 'CLOSED':
        return [
          AppCard(
            color: RC.success.withValues(alpha: context.isDark ? .18 : .07),
            child: Row(children: [
              const Icon(Icons.celebration_outlined, color: RC.success, size: 32),
              const SizedBox(width: 12),
              Expanded(child: Text(_status == 'CLOSED' ? 'Trip complete. You have been paid by Rihla.' : 'Delivered. Rihla pays you once the agency confirms (or automatically after 24 h).', style: TextStyle(color: context.rc.heading, fontWeight: FontWeight.w600))),
            ]),
          ),
        ];
      case 'DISPUTED':
        return [Banner2(text: 'The agency raised an issue: ${trip['disputeReason'] ?? ''}. Rihla will sort it out and contact you.', color: RC.danger, icon: Icons.report_problem_outlined)];
      case 'CANCELLED':
        return [const Banner2(text: 'This trip was cancelled.', color: RC.muted, icon: Icons.cancel_outlined)];
      default:
        return [];
    }
  }
}
