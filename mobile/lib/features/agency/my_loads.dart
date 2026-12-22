import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import '../driver/driver_home.dart' show bellButton;
import 'load_detail.dart';

const _openStatuses = ['AWAITING_PAYMENT', 'POSTED'];
// Delivered (waiting for your confirmation) and disputed loads still need you, so they stay in "In progress".
const _needsYou = ['DELIVERED', 'DISPUTED'];
const _doneStatuses = ['POD_VERIFIED', 'CLOSED', 'CANCELLED'];

/// My loads in three tabs: Open / In progress / Done.
class MyLoadsScreen extends StatelessWidget {
  const MyLoadsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: RihlaPage(
        back: false,
        title: t(context, 'myLoads'),
        actions: [bellButton(context)],
        body: AsyncView<Map>(
          load: () async => await Api.instance.get('/api/agency/loads') as Map,
          builder: (context, data, reload) {
            final trips = ((data['trips'] as List?) ?? []).cast<Map>();
            final groups = [
              trips.where((tr) => _openStatuses.contains(tr['status'])).toList(),
              trips.where((tr) => activeTripStatuses.contains(tr['status']) || _needsYou.contains(tr['status'])).toList(),
              trips.where((tr) => _doneStatuses.contains(tr['status'])).toList(),
            ];
            return Column(children: [
              Material(
                color: context.rc.card,
                child: TabBar(
                  labelColor: context.rc.accent,
                  unselectedLabelColor: context.rc.text,
                  indicatorColor: context.rc.accent,
                  tabs: [
                    Tab(text: '${t(context, 'open')} (${groups[0].length})'),
                    Tab(text: '${t(context, 'inProgress')} (${groups[1].length})'),
                    Tab(text: '${t(context, 'doneTab')} (${groups[2].length})'),
                  ],
                ),
              ),
              Expanded(
                child: TabBarView(children: [
                  for (final g in groups)
                    RefreshIndicator(
                      onRefresh: reload,
                      child: g.isEmpty
                          ? ListView(children: const [EmptyState(icon: Icons.inventory_2_outlined, title: 'Nothing here', text: 'Pull down to refresh.')])
                          : ListView.separated(
                              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                              itemCount: g.length,
                              separatorBuilder: (_, _) => const SizedBox(height: 10),
                              itemBuilder: (context, i) => TripCard(trip: g[i], onReturn: reload),
                            ),
                    ),
                ]),
              ),
            ]);
          },
        ),
      ),
    );
  }
}

/// One load in the agency's lists.
class TripCard extends StatelessWidget {
  const TripCard({super.key, required this.trip, required this.onReturn, this.highlight});
  final Map trip;
  final Future<void> Function() onReturn;
  final String? highlight;

  @override
  Widget build(BuildContext context) {
    final load = (trip['load'] as Map?) ?? {};
    final driver = trip['driver'] as Map?;
    final drawdown = trip['drawdown'] as Map?;
    return AppCard(
      padding: const EdgeInsets.all(14),
      onTap: () async {
        await Navigator.push(context, MaterialPageRoute(builder: (_) => LoadDetailScreen(loadId: load['id'] as String? ?? trip['loadId'] as String)));
        onReturn();
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          StatusChip(tripStatus, trip['status'] as String?),
          const SizedBox(width: 6),
          if (load['paymentMethod'] == 'PAY_LATER') Chip2('Pay Later', context.rc.accent) else if (load['paymentMethod'] == 'TABBY') const Chip2('Tabby', Color(0xFF3BFFC1)),
          const Spacer(),
          Text(money(trip['priceMinor'] as num?, load['currency'] as String?), style: heading(context, size: 16)),
        ]),
        const SizedBox(height: 10),
        RouteLine(load['pickupAddress'] as String?, load['dropAddress'] as String?, dense: true),
        const SizedBox(height: 8),
        Row(children: [
          Icon(Icons.schedule, size: 14, color: context.rc.muted),
          const SizedBox(width: 4),
          Text(dateTime(load['pickupWindowStart']), style: TextStyle(fontSize: 12, color: context.rc.muted)),
          const Spacer(),
          if (driver != null) ...[
            Icon(Icons.person_outline, size: 14, color: context.rc.muted),
            const SizedBox(width: 4),
            Text(driver['name'] as String? ?? '', style: TextStyle(fontSize: 12, color: context.rc.text)),
          ] else if (drawdown != null)
            StatusChip(drawdownStatus, drawdown['status'] as String?),
        ]),
        if (highlight != null) ...[
          const SizedBox(height: 10),
          Banner2(text: highlight!, color: RC.info, icon: Icons.touch_app_outlined),
        ],
      ]),
    );
  }
}
