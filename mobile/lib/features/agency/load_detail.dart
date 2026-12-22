import 'dart:async';

import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/route_map.dart';
import '../../ui/trip_widgets.dart';
import '../../ui/reviews.dart';
import '../../ui/vehicle_picker.dart';
import '../../ui/widgets.dart';
import 'key_facts.dart';

/// One load for the agency: live truck, the codes to hand over, bids, confirm delivery, payment.
class LoadDetailScreen extends StatefulWidget {
  const LoadDetailScreen({super.key, required this.loadId});
  final String loadId;
  @override
  State<LoadDetailScreen> createState() => _LoadDetailScreenState();
}

class _LoadDetailScreenState extends State<LoadDetailScreen> with WidgetsBindingObserver {
  Map? _data;
  Object? _error;
  Timer? _timer;
  Map? _track;
  final List<LatLng> _trail = [];
  String? _since;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
    _timer = Timer.periodic(Config.trackEvery, (_) => _tick());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  /// Back from a Tabby checkout in the browser: read the load again.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _load();
  }

  Map? get _trip => _data?['trip'] as Map?;
  String get _status => _trip?['status'] as String? ?? '';
  bool get _tracking => ['ACCEPTED', 'AT_PICKUP', 'IN_TRANSIT', 'AT_DROP', 'DELIVERED', 'POD_VERIFIED', 'CLOSED', 'DISPUTED'].contains(_status);
  bool get _live => ['ACCEPTED', 'AT_PICKUP', 'IN_TRANSIT', 'AT_DROP'].contains(_status);

  Future<void> _load() async {
    try {
      final d = await Api.instance.get('/api/agency/loads/${widget.loadId}') as Map;
      if (!mounted) return;
      final statusChanged = _data != null && (d['trip'] as Map)['status'] != _status;
      setState(() {
        _data = d;
        _error = null;
      });
      if (_tracking && (_track == null || statusChanged)) await _pollTrack();
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _pollTrack() async {
    final tripId = _trip?['id'];
    if (tripId == null) return;
    try {
      final r = await Api.instance.get('/api/trips/$tripId/track', _since == null ? null : {'since': _since!}) as Map;
      final pings = ((r['pings'] as List?) ?? []).cast<Map>();
      if (!mounted) return;
      setState(() {
        _track = r;
        _trail.addAll(pings.map((p) => LatLng(asDouble(p['lat']), asDouble(p['lng']))));
        if (pings.isNotEmpty) _since = pings.last['recordedAt'] as String?;
      });
      // The driver moved the trip on (e.g. arrived): refresh the rest of the screen.
      if (r['status'] != _status) _load();
    } catch (_) {/* keep the last position */}
  }

  void _tick() {
    if (_live) {
      _pollTrack();
    } else if (_status == 'POSTED' || _status == 'AWAITING_PAYMENT') {
      _load(); // new bids / payment confirmation
    }
  }

  Future<Object?> _tripAction(String action, [Map<String, Object?> extra = const {}]) async {
    await Api.instance.post('/api/trips/${_trip!['id']}/action', {'action': action, ...extra});
    await _load();
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final trip = _trip;
    if (trip == null) {
      return RihlaPage(title: t(context, 'myLoads'), body: _error == null ? const LoadingList() : ErrorState(message: errorText(_error!), onRetry: _load));
    }
    final load = trip['load'] as Map;
    final cur = load['currency'] as String?;
    final driver = trip['driver'] as Map?;
    final docs = ((_data!['documents'] as List?) ?? []).cast<Map>();
    final bids = ((_data!['bids'] as List?) ?? []).cast<Map>();
    final last = _track?['last'] as Map?;
    final pickupVerified = trip['pickupVerifiedAt'] != null;
    final showPickupCode = ['POSTED', 'ACCEPTED', 'AT_PICKUP'].contains(_status) && !pickupVerified;
    final codeNeeded = load['deliveryOtpRequired'] != false;
    final showDeliveryCode = codeNeeded && pickupVerified && ['AT_PICKUP', 'IN_TRANSIT', 'AT_DROP'].contains(_status);
    final cargo = cargoText(load);
    final reviews = _data!['reviews'] as Map?;
    final cancellable = ['AWAITING_PAYMENT', 'POSTED', 'ACCEPTED', 'AT_PICKUP'].contains(_status) && !pickupVerified;

    return RihlaPage(
      title: '${(load['pickupAddress'] as String).split(',').first} → ${(load['dropAddress'] as String).split(',').first}',
      subtitle: '${load['goodsType']} · ${load['weightTonnes']} t · ${vehicleLabel(load['vehicleType'] as String?)}',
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
          RouteMap(load: load, truck: last == null ? null : LatLng(asDouble(last['lat']), asDouble(last['lng'])), trail: _trail, height: 240),
          if (_live && _track != null) ...[
            const SizedBox(height: 8),
            Row(children: [
              Icon(last == null ? Icons.gps_not_fixed : Icons.gps_fixed, size: 16, color: last == null ? context.rc.muted : RC.success),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  last == null ? 'Waiting for the driver\'s first GPS position…' : 'Live · ${km(_track!['remainingMeters'] as num?)} to go${_track!['etaSeconds'] != null ? ' · ~${duration(_track!['etaSeconds'] as num?)}' : ''} · updated ${timeAgo(last['recordedAt'])}',
                  style: TextStyle(fontSize: 12, color: context.rc.text),
                ),
              ),
            ]),
          ],
          if (_status == 'DISPUTED') ...[const SizedBox(height: 12), Banner2(text: 'Issue raised: ${trip['disputeReason'] ?? ''}. Rihla will review the proof of delivery and contact you.', color: RC.danger, icon: Icons.report_problem_outlined)],
          if (_status == 'AWAITING_PAYMENT') ...[const SizedBox(height: 12), _TabbyRetry(loadId: widget.loadId, onDone: _load)],
          if (showPickupCode || showDeliveryCode) ...[
            const SizedBox(height: 12),
            _CodeCard(
              label: showPickupCode ? 'Pickup code' : 'Delivery code',
              code: (showPickupCode ? trip['pickupOtp'] : trip['deliveryOtp']) as String? ?? '----',
              help: showPickupCode ? 'Give this to the driver at pickup. They enter it to confirm loading.' : 'Give this to the receiver. The driver enters it to complete delivery.',
            ),
          ],
          if (!codeNeeded && !['CANCELLED', 'CLOSED'].contains(_status)) ...[
            const SizedBox(height: 12),
            const Banner2(text: 'Delivery without a code: the driver completes delivery with a photo of the signed delivery note. Check it before you confirm.', icon: Icons.fact_check_outlined),
          ],
          if (_status == 'DELIVERED') ...[
            const SizedBox(height: 12),
            AppCard(
              color: RC.info.withValues(alpha: context.isDark ? .18 : .06),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('The driver has delivered', style: heading(context, size: 16)),
                const SizedBox(height: 4),
                Text('Check the proof of delivery below. Confirm to let Rihla pay the driver. It confirms itself 24 h after delivery.', style: TextStyle(color: context.rc.text)),
                const SizedBox(height: 12),
                ActionButton(label: t(context, 'confirmDelivery'), icon: Icons.verified, success: 'Delivery confirmed · Rihla will pay the driver', onPressed: () => _tripAction('CONFIRM_DELIVERY')),
                const SizedBox(height: 8),
                ActionButton(
                  label: t(context, 'raiseIssue'),
                  kind: BtnKind.outline,
                  icon: Icons.report_problem_outlined,
                  success: 'Issue raised · Rihla will review it',
                  onPressed: () async {
                    final reason = await askReason(context, title: t(context, 'raiseIssue'), hint: 'What went wrong? e.g. 3 cartons damaged');
                    if (reason == null) return false;
                    return _tripAction('DISPUTE', {'reason': reason});
                  },
                ),
              ]),
            ),
          ],
          if (driver != null) ...[
            SectionTitle('Driver'),
            AppCard(
              child: Row(children: [
                CircleAvatar(backgroundColor: context.rc.tint, child: Icon(vehicleIcon(driver['vehicleType'] as String?), color: context.rc.accent)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(driver['name'] as String? ?? '', style: heading(context, size: 16)),
                    Text('${vehicleLabel(driver['vehicleType'] as String?)} · ${driver['vehicleNumber'] ?? ''}', style: TextStyle(color: context.rc.text, fontSize: 13)),
                    const SizedBox(height: 2),
                    RatingBadge(rating: _data!['driverRating'] as Map?),
                  ]),
                ),
              ]),
            ),
            if (reviews != null) ...[
              const SizedBox(height: 12),
              TripReviewCard(key: ValueKey('review-${(reviews['mine'] as Map?)?['updatedAt']}'), tripId: trip['id'] as String, reviews: reviews, title: t(context, 'rateDriver'), onSaved: _load),
            ],
          ],
          if (_status == 'POSTED' || bids.isNotEmpty) ...[
            SectionTitle('${t(context, 'bids')} (${_status == 'POSTED' ? bids.where((b) => b['status'] == 'ACTIVE').length : bids.length})'),
            if (bids.isEmpty)
              AppCard(child: Text('Waiting for a driver. Verified drivers with a matching vehicle can accept your price or bid.', style: TextStyle(color: context.rc.text)))
            else
              for (final b in bids) Padding(padding: const EdgeInsets.only(bottom: 10), child: _BidCard(bid: b, load: load, open: _status == 'POSTED', onAwarded: _load)),
          ],
          if (docs.isNotEmpty) ...[
            SectionTitle('Photos'),
            AppCard(
              child: Column(children: [
                PhotoRow(label: 'Pickup photos', docs: docs.where((d) => d['kind'] == 'PICKUP_PHOTO').toList()),
                const SizedBox(height: 12),
                PhotoRow(label: 'Proof of delivery', docs: docs.where((d) => d['kind'] == 'POD').toList()),
              ]),
            ),
          ],
          SectionTitle('Payment', trailing: const SimulatedPill()),
          _PaymentCard(trip: trip, load: load),
          SectionTitle('Details'),
          AppCard(
            child: Column(children: [
              InfoRow('Pickup', load['pickupAddress'] as String? ?? ''),
              InfoRow('Drop', load['dropAddress'] as String? ?? ''),
              InfoRow('Pickup window', '${dateTime(load['pickupWindowStart'])} – ${dateTime(load['pickupWindowEnd'])}'),
              InfoRow('Distance', '${km(load['distanceMeters'] as num?)} · ~${duration(load['durationSeconds'] as num?)}'),
              if (cargo != null) InfoRow(t(context, 'cargoSize'), cargo),
              InfoRow(t(context, 'deliveryCheck'), codeNeeded ? 'Delivery code' : 'No code (photo only)'),
              InfoRow('Posted price', money(load['priceMinor'] as num?, cur)),
              InfoRow('Agreed price', money(trip['priceMinor'] as num?, cur), bold: true),
            ]),
          ),
          SectionTitle('Timeline'),
          TripTimeline(events: (trip['events'] as List?) ?? []),
          if (cancellable) ...[
            const SizedBox(height: 16),
            ActionButton(
              label: t(context, 'cancelLoad'),
              kind: BtnKind.outline,
              icon: Icons.cancel_outlined,
              success: 'Load cancelled',
              onPressed: () async {
                final reason = await askReason(context, title: t(context, 'cancelLoad'), hint: 'Reason for cancelling', min: 3);
                if (reason == null) return false;
                return _tripAction('CANCEL', {'reason': reason});
              },
            ),
          ],
          const SizedBox(height: 32),
        ]),
      ),
    );
  }
}

class _CodeCard extends StatelessWidget {
  const _CodeCard({required this.label, required this.code, required this.help});
  final String label, code, help;
  @override
  Widget build(BuildContext context) => AppCard(
        color: context.rc.amber.withValues(alpha: context.isDark ? .18 : .1),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: heading(context, size: 15)),
              const SizedBox(height: 4),
              Text(help, style: TextStyle(fontSize: 13, color: context.rc.text)),
            ]),
          ),
          const SizedBox(width: 12),
          Text(code, style: heading(context, size: 30, weight: FontWeight.w800).copyWith(letterSpacing: 6)),
        ]),
      );
}

class _PaymentCard extends StatelessWidget {
  const _PaymentCard({required this.trip, required this.load});
  final Map trip, load;
  static const _method = {'DIRECT': 'Paid to Rihla directly', 'PAY_LATER': 'Rihla Pay Later', 'TABBY': 'Tabby (pay in instalments)'};
  static const _collection = {'CREATED': 'Started', 'PROCESSING': 'Processing', 'AUTHORIZED': 'Authorized', 'RECEIVED': 'Received by Rihla', 'REFUNDED': 'Refunded', 'CANCELLED': 'Cancelled', 'FAILED': 'Failed'};
  @override
  Widget build(BuildContext context) {
    final cur = load['currency'] as String?;
    final drawdown = trip['drawdown'] as Map?;
    final collections = ((trip['collections'] as List?) ?? []).cast<Map>();
    final payouts = ((trip['payouts'] as List?) ?? []).cast<Map>();
    return AppCard(
      child: Column(children: [
        InfoRow('Method', _method[load['paymentMethod']] ?? '${load['paymentMethod']}'),
        if (drawdown != null) ...[
          InfoRow('Pay Later loan', '${money(asInt(drawdown['principalMinor']) + asInt(drawdown['feeMinor']), cur)} · ${styleOf(drawdownStatus, drawdown['status'] as String?).label}'),
          if (drawdown['dueDate'] != null) InfoRow('Repay by', dateOnly(drawdown['dueDate'])),
        ],
        for (final c in collections) InfoRow('Into Rihla', '${money(c['amountMinor'] as num?, c['currency'] as String?)} · ${_collection[c['status']] ?? c['status']}'),
        for (final p in payouts) InfoRow('Rihla → driver', '${money(p['amountMinor'] as num?, p['currency'] as String?)} · ${styleOf(payoutStatus, p['status'] as String?).label}'),
      ]),
    );
  }
}

class _TabbyRetry extends StatelessWidget {
  const _TabbyRetry({required this.loadId, required this.onDone});
  final String loadId;
  final Future<void> Function() onDone;
  @override
  Widget build(BuildContext context) => AppCard(
        color: RC.warning.withValues(alpha: .08),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Waiting for the Tabby payment', style: heading(context, size: 16)),
          const SizedBox(height: 4),
          Text('Drivers can\'t see this load until Tabby approves the payment.', style: TextStyle(color: context.rc.text)),
          const SizedBox(height: 12),
          ActionButton(
            label: 'Open Tabby checkout',
            kind: BtnKind.amber,
            icon: Icons.open_in_new,
            onPressed: () async {
              final r = await Api.instance.post('/api/loads/$loadId/tabby') as Map;
              final url = r['redirect'] as String?;
              if (url != null && url.startsWith('http')) {
                await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
              } else if (r['rejection'] != null) {
                throw ApiException(r['rejection'] as String);
              }
              await onDone();
              return false;
            },
          ),
        ]),
      );
}

/// A driver's bid. Awarding may ask for the new key facts (Pay Later), a top-up (Direct) or a new Tabby checkout.
class _BidCard extends StatelessWidget {
  const _BidCard({required this.bid, required this.load, required this.open, required this.onAwarded});
  final Map bid, load;
  final bool open;
  final Future<void> Function() onAwarded;

  Future<Object?> _award(BuildContext context) async {
    final cur = load['currency'] as String? ?? 'INR';
    final name = (bid['driver'] as Map?)?['name'] ?? 'the driver';
    if (!await confirm(context, title: 'Award to $name?', text: 'The trip goes to $name at ${money(bid['amountMinor'] as num?, cur)}. Other bids are closed.', yes: t(context, 'award'))) return false;
    Map<String, Object?> body = {};
    for (var round = 0; round < 4; round++) {
      final r = await Api.instance.post('/api/loads/${load['id']}/bids/${bid['id']}/award', body) as Map;
      switch (r['status']) {
        case 'AWARDED':
          toast('Bid awarded · the driver has been told');
          await onAwarded();
          return false;
        case 'NEEDS_KEY_FACTS':
          if (!context.mounted) return false;
          final otp = await sheet<String>(context, KeyFactsSheet(keyFacts: r['keyFacts'] as Map, currency: r['currency'] as String? ?? cur, title: 'New key facts for this bid'));
          if (otp == null) return false;
          body = {...body, 'otp': otp};
        case 'NEEDS_TOP_UP':
          if (!context.mounted) return false;
          final ok = await confirm(context, title: 'Pay the difference', text: 'This bid is above your posted price. You pay Rihla ${money(r['topUpMinor'] as num?, r['currency'] as String? ?? cur)} more (simulated).', yes: 'Pay and award');
          if (!ok) return false;
          body = {...body, 'confirmTopUp': true};
        case 'NEEDS_EMAIL':
          if (!context.mounted) return false;
          final email = await askReason(context, title: 'Email for Tabby', hint: 'you@company.com', min: 5);
          if (email == null) return false;
          body = {...body, 'buyerEmail': email};
        case 'REDIRECT':
          await launchUrl(Uri.parse(r['url'] as String), mode: LaunchMode.externalApplication);
          toast('Finish the Tabby payment, then come back');
          await onAwarded();
          return false;
        case 'TABBY_REJECTED':
          throw ApiException(r['message'] as String? ?? 'Tabby did not approve this payment.');
        default:
          throw ApiException('Unexpected answer from the server.');
      }
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final driver = (bid['driver'] as Map?) ?? {};
    final vehicle = (driver['vehicle'] as Map?) ?? {};
    final cur = load['currency'] as String?;
    final diff = asInt(bid['amountMinor']) - asInt(load['priceMinor']);
    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          CircleAvatar(radius: 18, backgroundColor: context.rc.tint, child: Text((driver['name'] as String? ?? '?').substring(0, 1), style: TextStyle(color: context.rc.accent, fontWeight: FontWeight.w800))),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(driver['name'] as String? ?? '', style: heading(context, size: 15)),
              Text('${vehicle['label'] ?? ''} · ${bid['completedTrips'] ?? 0} trips done', style: TextStyle(fontSize: 12, color: context.rc.muted)),
              const SizedBox(height: 2),
              RatingBadge(rating: driver['rating'] as Map?),
            ]),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(money(bid['amountMinor'] as num?, cur), style: heading(context, size: 17)),
            if (diff != 0) Text('${diff > 0 ? '+' : '−'}${money(diff.abs(), cur)}', style: TextStyle(fontSize: 12, color: diff > 0 ? RC.warning : RC.success, fontWeight: FontWeight.w700)),
          ]),
        ]),
        if ((bid['note'] as String?)?.isNotEmpty == true) Padding(padding: const EdgeInsets.only(top: 8), child: Text('"${bid['note']}"', style: TextStyle(fontStyle: FontStyle.italic, color: context.rc.text))),
        const SizedBox(height: 10),
        if (open && bid['status'] == 'ACTIVE')
          ActionButton(label: t(context, 'award'), icon: Icons.emoji_events_outlined, onPressed: () => _award(context))
        else
          Align(alignment: AlignmentDirectional.centerStart, child: StatusChip(bidStatus, bid['status'] as String?)),
      ]),
    );
  }
}
