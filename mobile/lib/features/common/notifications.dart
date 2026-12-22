import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import '../agency/load_detail.dart';
import '../driver/trip_screen.dart';

/// Activity feed built from trip events (GET /api/notifications).
class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});

  static IconData _icon(String? to, String type) => switch (to ?? type) {
        'ACCEPTED' => Icons.handshake_outlined,
        'AT_PICKUP' => Icons.place_outlined,
        'IN_TRANSIT' => Icons.local_shipping_outlined,
        'AT_DROP' => Icons.flag_outlined,
        'DELIVERED' || 'POD_VERIFIED' => Icons.inventory_2_outlined,
        'CLOSED' => Icons.payments_outlined,
        'DISPUTED' => Icons.report_problem_outlined,
        'CANCELLED' => Icons.cancel_outlined,
        _ => Icons.notifications_none,
      };

  @override
  Widget build(BuildContext context) {
    final agency = Session.instance.role == 'AGENCY';
    return RihlaPage(
      title: t(context, 'notifications'),
      body: AsyncView<Map>(
        load: () async => await Api.instance.get('/api/notifications') as Map,
        builder: (context, data, _) {
          final items = (data['items'] as List?) ?? [];
          if (items.isEmpty) {
            return ListView(children: [EmptyState(icon: Icons.notifications_none, title: t(context, 'noNotifications'), text: t(context, 'noNotificationsText'))]);
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, i) {
              final e = items[i] as Map;
              final to = e['to'] as String?;
              final s = to != null ? styleOf(tripStatus, to) : StatusStyle(e['type'] as String? ?? '', context.rc.accent);
              return AppCard(
                padding: const EdgeInsets.all(14),
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => agency ? LoadDetailScreen(loadId: e['loadId'] as String) : TripScreen(tripId: e['tripId'] as String)),
                ),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(color: s.color.withValues(alpha: .12), shape: BoxShape.circle),
                    child: Icon(_icon(to, e['type'] as String? ?? ''), color: s.color, size: 20),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(e['note'] as String? ?? s.label, style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading)),
                      const SizedBox(height: 2),
                      Text('${_short(e['pickupAddress'])} → ${_short(e['dropAddress'])}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: context.rc.text)),
                      const SizedBox(height: 2),
                      Text(timeAgo(e['createdAt']), style: TextStyle(fontSize: 12, color: context.rc.muted)),
                    ]),
                  ),
                ]),
              );
            },
          );
        },
      ),
    );
  }

  static String _short(dynamic address) => (address as String? ?? '').split(',').first;
}
