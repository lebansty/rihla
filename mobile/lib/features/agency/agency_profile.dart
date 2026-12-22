import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/clearing_agents.dart';
import '../../ui/reviews.dart';
import '../../ui/trip_widgets.dart';
import '../../ui/widgets.dart';
import '../common/settings.dart';

class AgencyProfileScreen extends StatelessWidget {
  const AgencyProfileScreen({super.key});

  static const _docNames = {'VAT_CERT': 'VAT / GST certificate', 'REG_CERT': 'Company registration'};

  @override
  Widget build(BuildContext context) {
    return RihlaPage(
      back: false,
      title: t(context, 'profile'),
      body: AsyncView<(Map, Map)>(
        load: () async {
          final r = await Future.wait([Api.instance.get('/api/me'), Api.instance.get('/api/agency/profile')]);
          return (r[0] as Map, r[1] as Map);
        },
        builder: (context, data, reload) {
          final (me, p) = data;
          final user = me['user'] as Map;
          final org = (p['org'] as Map?) ?? {};
          final docs = ((p['documents'] as List?) ?? []).cast<Map>();
          return ListView(padding: const EdgeInsets.all(16), children: [
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  CircleAvatar(radius: 26, backgroundColor: context.rc.tint, child: Icon(Icons.apartment_rounded, color: context.rc.accent)),
                  const SizedBox(width: 12),
                  Expanded(child: Text(org['name'] as String? ?? '', style: heading(context, size: 18))),
                  StatusChip(verificationStatus, org['verificationStatus'] as String?),
                ]),
                const SizedBox(height: 10),
                InfoRow('VAT / GST', org['vatNumber'] as String? ?? '—'),
                InfoRow('Registration', org['companyRegNumber'] as String? ?? '—'),
                InfoRow('Company phone', org['companyPhone'] as String? ?? '—'),
                InfoRow('Country', org['countryCode'] as String? ?? '—'),
                const Divider(height: 18),
                InfoRow('You', '${user['name'] ?? ''}'),
                InfoRow('Login phone', user['phone'] as String? ?? ''),
                if (org['rejectionReason'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Banner2(text: org['rejectionReason'] as String, color: RC.danger)),
              ]),
            ),
            SectionTitle(t(context, 'clearingAgents')),
            ClearingAgentsCard(
              agents: (p['clearingAgents'] as List?) ?? [],
              onChanged: reload,
              initialDial: dials.firstWhere((d) => d.country == org['countryCode'], orElse: () => dials.first).code,
            ),
            SectionTitle(t(context, 'reviews'), trailing: RatingBadge(rating: p['rating'] as Map?, size: 14)),
            AppCard(child: ReviewList(reviews: (p['reviews'] as List?) ?? [])),
            SectionTitle(t(context, 'documents')),
            AppCard(
              child: Column(children: [
                for (final doc in docs)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(children: [
                      DocThumb(doc: doc, size: 48),
                      const SizedBox(width: 12),
                      Expanded(child: Text(_docNames[doc['kind']] ?? doc['kind'] as String, style: TextStyle(color: context.rc.heading, fontWeight: FontWeight.w600))),
                      Text(dateOnly(doc['createdAt']), style: TextStyle(fontSize: 12, color: context.rc.muted)),
                    ]),
                  ),
                if (docs.isEmpty) Text('No documents.', style: TextStyle(color: context.rc.muted)),
              ]),
            ),
            SectionTitle('Settings'),
            const SettingsCard(),
            const SizedBox(height: 24),
          ]);
        },
      ),
    );
  }
}
