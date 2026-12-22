import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import 'driver_home.dart';
import 'trip_screen.dart';

/// Money Rihla has paid the driver, money on its way, and every trip.
class EarningsScreen extends StatelessWidget {
  const EarningsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return RihlaPage(
      back: false,
      title: t(context, 'earnings'),
      subtitle: 'Rihla pays 100% of the agreed price after delivery',
      actions: [bellButton(context)],
      body: AsyncView<Map>(
        load: () async => await Api.instance.get('/api/driver/trips') as Map,
        builder: (context, data, reload) {
          final trips = ((data['trips'] as List?) ?? []).cast<Map>();
          final payouts = trips.expand((tr) => ((tr['payouts'] as List?) ?? []).cast<Map>()).toList();
          final cur = trips.isEmpty ? null : (trips.first['load'] as Map)['currency'] as String?;
          final paid = payouts.where((p) => p['status'] == 'PAID').fold<int>(0, (s, p) => s + asInt(p['amountMinor']));
          final coming = payouts.where((p) => p['status'] != 'PAID' && p['status'] != 'FAILED').fold<int>(0, (s, p) => s + asInt(p['amountMinor']));
          final awaiting = trips.where((tr) => ['DELIVERED', 'POD_VERIFIED'].contains(tr['status']) && ((tr['payouts'] as List?) ?? []).isEmpty).fold<int>(0, (s, tr) => s + asInt(tr['priceMinor']));
          return ListView(padding: const EdgeInsets.all(16), children: [
            AppCard(
              color: RC.navy,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(t(context, 'paidByRihla'), style: const TextStyle(color: Color(0xFFB6C2D4)))),
                  const SimulatedPill(),
                ]),
                const SizedBox(height: 8),
                Text(money(paid, cur), style: heading(context, size: 34, weight: FontWeight.w800, color: Colors.white)),
                const SizedBox(height: 4),
                Text('${trips.where((tr) => tr['status'] == 'CLOSED').length} ${t(context, 'tripsDone').toLowerCase()}', style: const TextStyle(color: Color(0xFFB6C2D4))),
              ]),
            ),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: StatTile(label: 'On its way', value: money(coming, cur), icon: Icons.schedule_send_outlined)),
              const SizedBox(width: 12),
              Expanded(child: StatTile(label: 'Waiting for confirmation', value: money(awaiting, cur), icon: Icons.hourglass_bottom_rounded)),
            ]),
            SectionTitle(t(context, 'history')),
            if (trips.isEmpty) EmptyState(icon: Icons.receipt_long_outlined, title: 'No trips yet', text: 'Trips you carry appear here with their payment.'),
            for (final tr in trips)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  onTap: () async {
                    await Navigator.push(context, MaterialPageRoute(builder: (_) => TripScreen(tripId: tr['id'] as String)));
                    reload();
                  },
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text(dateOnly(tr['createdAt']), style: TextStyle(fontSize: 12, color: context.rc.muted))),
                      StatusChip(tripStatus, tr['status'] as String?),
                    ]),
                    const SizedBox(height: 8),
                    RouteLine((tr['load'] as Map)['pickupAddress'] as String?, (tr['load'] as Map)['dropAddress'] as String?, dense: true),
                    const SizedBox(height: 8),
                    Row(children: [
                      Text(money(tr['priceMinor'] as num?, (tr['load'] as Map)['currency'] as String?), style: heading(context, size: 16)),
                      const Spacer(),
                      for (final p in ((tr['payouts'] as List?) ?? []).cast<Map>()) StatusChip(payoutStatus, p['status'] as String?),
                    ]),
                  ]),
                ),
              ),
            const SizedBox(height: 24),
          ]);
        },
      ),
    );
  }
}
