import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import '../driver/driver_home.dart' show VerificationBanner, bellButton;
import 'my_loads.dart';

class AgencyHome extends StatelessWidget {
  const AgencyHome({super.key, required this.onPost, required this.onOpenTab});
  final Future<void> Function() onPost;
  final void Function(int tab) onOpenTab;

  @override
  Widget build(BuildContext context) {
    return AsyncView<Map>(
      load: () async => await Api.instance.get('/api/agency/home') as Map,
      builder: (context, data, reload) {
        final trips = ((data['trips'] as List?) ?? []).cast<Map>();
        final credit = data['credit'] as Map?;
        final open = trips.where((tr) => tr['status'] == 'POSTED' || tr['status'] == 'AWAITING_PAYMENT').length;
        final moving = trips.where((tr) => activeTripStatuses.contains(tr['status'])).length;
        final toConfirm = trips.where((tr) => tr['status'] == 'DELIVERED').toList();
        return RihlaPage(
          back: false,
          title: data['orgName'] as String? ?? t(context, 'home'),
          subtitle: 'Agency dashboard',
          actions: [bellButton(context)],
          body: RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
              VerificationBanner(status: data['verificationStatus'] as String?),
              Row(children: [
                Expanded(child: StatTile(label: 'Open loads', value: '$open', icon: Icons.inventory_2_outlined)),
                const SizedBox(width: 12),
                Expanded(child: StatTile(label: 'On the road', value: '$moving', icon: Icons.local_shipping_outlined)),
              ]),
              const SizedBox(height: 12),
              if (credit != null) CreditCard(credit: credit, onTap: () => onOpenTab(2)) else _NoCredit(),
              if (toConfirm.isNotEmpty) ...[
                SectionTitle('Waiting for you'),
                for (final tr in toConfirm)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: TripCard(trip: tr, onReturn: reload, highlight: 'Delivered · confirm to pay the driver'),
                  ),
              ],
              SectionTitle('Recent loads', trailing: TextButton(onPressed: () => onOpenTab(1), child: const Text('See all'))),
              if (trips.isEmpty)
                EmptyState(
                  icon: Icons.add_box_outlined,
                  title: 'Post your first load',
                  text: 'Verified drivers with a matching vehicle can accept your price or bid.',
                  action: SizedBox(width: 200, child: FilledButton(onPressed: onPost, child: Text(t(context, 'postLoad')))),
                ),
              for (final tr in trips.take(5)) Padding(padding: const EdgeInsets.only(bottom: 10), child: TripCard(trip: tr, onReturn: reload)),
            ]),
          ),
        );
      },
    );
  }
}

class _NoCredit extends StatelessWidget {
  @override
  Widget build(BuildContext context) => AppCard(
        child: Row(children: [
          Icon(Icons.credit_card_off_outlined, color: context.rc.muted),
          const SizedBox(width: 12),
          const Expanded(child: Text('Rihla Pay Later is not enabled for your company yet. You can pay Rihla directly for each load.')),
        ]),
      );
}

/// Pay Later credit bar: used, reserved and available.
class CreditCard extends StatelessWidget {
  const CreditCard({super.key, required this.credit, this.onTap});
  final Map credit;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final cur = credit['currency'] as String?;
    final limit = asInt(credit['limitMinor']);
    final used = asInt(credit['usedMinor']);
    final reserved = asInt(credit['reservedMinor']);
    double frac(int v) => limit == 0 ? 0 : (v / limit).clamp(0, 1).toDouble();
    return AppCard(
      onTap: onTap,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Expanded(child: Text(t(context, 'creditAvailable'), style: TextStyle(color: context.rc.muted))), const SimulatedPill()]),
        const SizedBox(height: 6),
        Text(money(credit['bookableMinor'] as num?, cur), style: heading(context, size: 28, weight: FontWeight.w800)),
        const SizedBox(height: 12),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: SizedBox(
            height: 10,
            child: Row(children: [
              Expanded(flex: (frac(used) * 1000).round(), child: Container(color: context.rc.accent)),
              if (reserved > 0) const SizedBox(width: 2),
              Expanded(flex: (frac(reserved) * 1000).round(), child: Container(color: context.rc.amber)),
              const SizedBox(width: 2),
              Expanded(flex: ((1 - frac(used) - frac(reserved)).clamp(0, 1) * 1000).round(), child: Container(color: context.rc.border)),
            ]),
          ),
        ),
        const SizedBox(height: 8),
        Wrap(spacing: 14, children: [
          _Legend(color: context.rc.accent, text: 'Used ${money(used, cur)}'),
          if (reserved > 0) _Legend(color: context.rc.amber, text: 'Reserved ${money(reserved, cur)}'),
          _Legend(color: context.rc.border, text: 'Limit ${money(limit, cur)}'),
        ]),
      ]),
    );
  }
}

class _Legend extends StatelessWidget {
  const _Legend({required this.color, required this.text});
  final Color color;
  final String text;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
        const SizedBox(width: 4),
        Text(text, style: TextStyle(fontSize: 12, color: context.rc.text)),
      ]);
}
