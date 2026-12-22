import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import '../common/notifications.dart';
import 'trip_screen.dart';

Widget bellButton(BuildContext context) => IconButton(
      tooltip: t(context, 'notifications'),
      icon: const Icon(Icons.notifications_none_rounded, color: Colors.white),
      onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen())),
    );

/// Verification state, shown at the top of both homes until the account is verified.
class VerificationBanner extends StatelessWidget {
  const VerificationBanner({super.key, required this.status, this.reason});
  final String? status;
  final String? reason;
  @override
  Widget build(BuildContext context) {
    if (status == 'VERIFIED' || status == null) return const SizedBox.shrink();
    final rejected = status == 'REJECTED';
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: AppCard(
        color: (rejected ? RC.danger : RC.warning).withValues(alpha: context.isDark ? .18 : .07),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(rejected ? Icons.gpp_bad_outlined : Icons.hourglass_top_rounded, color: rejected ? RC.danger : RC.warning, size: 30),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t(context, rejected ? 'rejectedTitle' : 'pendingTitle'), style: heading(context, size: 16)),
              const SizedBox(height: 4),
              Text(rejected ? (reason ?? 'Contact Rihla support to fix your documents.') : t(context, 'pendingText'), style: TextStyle(color: context.rc.text)),
            ]),
          ),
        ]),
      ),
    );
  }
}

class DriverHome extends StatelessWidget {
  const DriverHome({super.key, required this.onOpenLoads});
  final VoidCallback onOpenLoads;

  Future<(Map, Map)> _load() async {
    final r = await Future.wait([Api.instance.get('/api/me'), Api.instance.get('/api/driver/home')]);
    return (r[0] as Map, r[1] as Map);
  }

  @override
  Widget build(BuildContext context) {
    return AsyncView<(Map, Map)>(
      load: _load,
      builder: (context, data, reload) {
        final (me, home) = data;
        final name = ((me['user'] as Map)['name'] as String? ?? '').split(' ').first;
        final driver = (home['driver'] as Map?) ?? {};
        final vehicle = (driver['vehicle'] as Map?) ?? {};
        final trip = home['activeTrip'] as Map?;
        final bids = (home['bids'] as List?) ?? [];
        final earnings = (home['earnings'] as Map?) ?? {};
        return RihlaPage(
          back: false,
          title: name.isEmpty ? t(context, 'home') : 'Hi, $name',
          subtitle: '${vehicle['label'] ?? '—'} · ${driver['vehicleNumber'] ?? ''}',
          actions: [bellButton(context)],
          body: RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.all(16), children: [
              VerificationBanner(status: home['verificationStatus'] as String?, reason: driver['rejectionReason'] as String?),
              _AvailabilityCard(available: driver['available'] == true, onChanged: reload),
              const SizedBox(height: 12),
              AppCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [Expanded(child: Text(t(context, 'earnings'), style: heading(context, size: 15))), const SimulatedPill()]),
                  const SizedBox(height: 10),
                  Text(money(earnings['paidMinor'] as num?, earnings['currency'] as String?), style: heading(context, size: 30, weight: FontWeight.w800)),
                  Text('${t(context, 'paidByRihla')} · ${earnings['completedTrips'] ?? 0} ${t(context, 'tripsDone').toLowerCase()}', style: TextStyle(color: context.rc.muted)),
                ]),
              ),
              SectionTitle(t(context, 'activeTrip')),
              if (trip != null)
                _ActiveTripCard(trip: trip, onReturn: reload)
              else
                AppCard(
                  child: Row(children: [
                    Icon(Icons.inventory_2_outlined, color: context.rc.accent),
                    const SizedBox(width: 12),
                    const Expanded(child: Text('No trip right now. Find a load that fits your truck.')),
                    TextButton(onPressed: onOpenLoads, child: Text(t(context, 'loads'))),
                  ]),
                ),
              SectionTitle(t(context, 'myBids')),
              if (bids.isEmpty)
                AppCard(child: Text(t(context, 'noBids'), style: TextStyle(color: context.rc.muted)))
              else
                for (final b in bids) Padding(padding: const EdgeInsets.only(bottom: 10), child: _BidRow(bid: b as Map, onReturn: reload)),
              const SizedBox(height: 24),
            ]),
          ),
        );
      },
    );
  }
}

class _AvailabilityCard extends StatefulWidget {
  const _AvailabilityCard({required this.available, required this.onChanged});
  final bool available;
  final Future<void> Function() onChanged;
  @override
  State<_AvailabilityCard> createState() => _AvailabilityCardState();
}

class _AvailabilityCardState extends State<_AvailabilityCard> {
  late bool _on = widget.available;
  bool _busy = false;

  Future<void> _toggle(bool v) async {
    setState(() {
      _on = v;
      _busy = true;
    });
    try {
      await Api.instance.patch('/api/driver/profile', {'available': v});
      toast(v ? 'You are online · agencies can see you' : 'You are offline');
    } catch (e) {
      setState(() => _on = !v);
      toast(errorText(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AppCard(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(children: [
          Container(width: 12, height: 12, decoration: BoxDecoration(shape: BoxShape.circle, color: _on ? RC.success : context.rc.muted)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t(context, 'available'), style: TextStyle(fontWeight: FontWeight.w700, color: context.rc.heading)),
              Text(t(context, _on ? 'availableOn' : 'availableOff'), style: TextStyle(fontSize: 12, color: context.rc.muted)),
            ]),
          ),
          if (_busy) const Padding(padding: EdgeInsets.only(right: 8), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))),
          Switch(value: _on, onChanged: _busy ? null : _toggle),
        ]),
      );
}

class _ActiveTripCard extends StatelessWidget {
  const _ActiveTripCard({required this.trip, required this.onReturn});
  final Map trip;
  final Future<void> Function() onReturn;
  @override
  Widget build(BuildContext context) {
    final load = (trip['load'] as Map?) ?? {};
    return AppCard(
      color: context.rc.tint,
      onTap: () async {
        await Navigator.push(context, MaterialPageRoute(builder: (_) => TripScreen(tripId: trip['id'] as String)));
        onReturn();
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [StatusChip(tripStatus, trip['status'] as String?), const Spacer(), Text(money(trip['priceMinor'] as num?, load['currency'] as String?), style: heading(context, size: 18))]),
        const SizedBox(height: 12),
        RouteLine(load['pickupAddress'] as String?, load['dropAddress'] as String?),
        const SizedBox(height: 12),
        Row(children: [Text('Open trip', style: TextStyle(color: context.rc.accent, fontWeight: FontWeight.w700)), Icon(Icons.chevron_right, color: context.rc.accent)]),
      ]),
    );
  }
}

class _BidRow extends StatelessWidget {
  const _BidRow({required this.bid, required this.onReturn});
  final Map bid;
  final Future<void> Function() onReturn;
  @override
  Widget build(BuildContext context) {
    final load = (bid['load'] as Map?) ?? {};
    final trip = load['trip'] as Map?;
    final won = bid['status'] == 'AWARDED' && trip != null;
    return AppCard(
      padding: const EdgeInsets.all(14),
      onTap: won
          ? () async {
              await Navigator.push(context, MaterialPageRoute(builder: (_) => TripScreen(tripId: trip['id'] as String)));
              onReturn();
            }
          : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text((load['agency'] as Map?)?['name'] as String? ?? '', style: TextStyle(color: context.rc.muted, fontSize: 12))),
          StatusChip(bidStatus, bid['status'] as String?),
        ]),
        const SizedBox(height: 8),
        RouteLine(load['pickupAddress'] as String?, load['dropAddress'] as String?, dense: true),
        const SizedBox(height: 8),
        Row(children: [
          Text('${t(context, 'yourBid')}: ', style: TextStyle(color: context.rc.muted)),
          Text(money(bid['amountMinor'] as num?, bid['currency'] as String?), style: heading(context, size: 15)),
          const Spacer(),
          Text('${t(context, 'postedPrice')}: ${money(load['priceMinor'] as num?, load['currency'] as String?)}', style: TextStyle(fontSize: 12, color: context.rc.muted)),
        ]),
      ]),
    );
  }
}
