import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import '../driver/driver_home.dart' show bellButton;
import 'agency_home.dart' show CreditCard;

/// Rihla Pay Later: the credit line and each loan, with Repay once the freight has been disbursed.
class PayLaterScreen extends StatelessWidget {
  const PayLaterScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return RihlaPage(
      back: false,
      title: t(context, 'payLater'),
      subtitle: 'Demo Finance Partner pays Rihla; you repay later',
      actions: [bellButton(context)],
      body: AsyncView<Map>(
        load: () async => await Api.instance.get('/api/agency/pay-later') as Map,
        builder: (context, data, reload) {
          final credit = data['credit'] as Map?;
          final loans = ((data['drawdowns'] as List?) ?? []).cast<Map>();
          final cur = credit?['currency'] as String?;
          final dueNow = loans.where((d) => ['DRIVER_PAID', 'DUE', 'OVERDUE'].contains(d['status'])).toList();
          final totalDue = dueNow.fold<int>(0, (s, d) => s + asInt(d['principalMinor']) + asInt(d['feeMinor']));
          if (credit == null) {
            return ListView(children: const [
              EmptyState(icon: Icons.credit_card_off_outlined, title: 'Pay Later is not enabled yet', text: 'Rihla sets a credit limit for verified companies. Until then, pay Rihla directly when you post a load.'),
            ]);
          }
          return ListView(padding: const EdgeInsets.all(16), children: [
            CreditCard(credit: credit),
            if (dueNow.isNotEmpty) ...[
              const SizedBox(height: 12),
              AppCard(
                color: RC.warning.withValues(alpha: context.isDark ? .18 : .08),
                child: Row(children: [
                  const Icon(Icons.event_note_outlined, color: RC.warning),
                  const SizedBox(width: 12),
                  Expanded(child: Text('To repay now', style: heading(context, size: 15))),
                  Text(money(totalDue, cur), style: heading(context, size: 18)),
                ]),
              ),
            ],
            SectionTitle('Loans (${loans.length})'),
            if (loans.isEmpty) AppCard(child: Text('No Pay Later loads yet. Choose Pay Later when you post a load.', style: TextStyle(color: context.rc.text))),
            for (final d in loans) Padding(padding: const EdgeInsets.only(bottom: 10), child: _LoanCard(loan: d, onRepaid: reload)),
            const SizedBox(height: 24),
          ]);
        },
      ),
    );
  }
}

class _LoanCard extends StatelessWidget {
  const _LoanCard({required this.loan, required this.onRepaid});
  final Map loan;
  final Future<void> Function() onRepaid;

  @override
  Widget build(BuildContext context) {
    final cur = loan['currency'] as String?;
    final total = asInt(loan['principalMinor']) + asInt(loan['feeMinor']);
    final trip = loan['trip'] as Map?;
    final load = trip?['load'] as Map?;
    final canRepay = ['DRIVER_PAID', 'DUE', 'OVERDUE'].contains(loan['status']);
    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(load == null ? 'Load' : '${(load['pickupAddress'] as String).split(',').first} → ${(load['dropAddress'] as String).split(',').first}', style: heading(context, size: 15))),
          StatusChip(drawdownStatus, loan['status'] as String?),
        ]),
        const SizedBox(height: 8),
        InfoRow('Freight', money(loan['principalMinor'] as num?, cur)),
        InfoRow('Fee', money(loan['feeMinor'] as num?, cur)),
        InfoRow('Total to repay', money(total, cur), bold: true),
        InfoRow('Tenor', '${loan['tenorDays']} days'),
        if (loan['dueDate'] != null) InfoRow('Due', dateOnly(loan['dueDate'])),
        if (loan['repaidAt'] != null) InfoRow('Repaid', dateOnly(loan['repaidAt'])),
        if (canRepay) ...[
          const SizedBox(height: 10),
          ActionButton(
            label: '${t(context, 'repay')} ${money(total, cur)}',
            icon: Icons.payments_outlined,
            kind: loan['status'] == 'OVERDUE' ? BtnKind.danger : BtnKind.primary,
            onPressed: () async {
              if (!await confirm(context, title: 'Repay ${money(total, cur)}?', text: 'You pay Demo Finance Partner back for this load (simulated — no real money).', yes: t(context, 'repay'))) return false;
              await Api.instance.post('/api/credit/repay', {'drawdownId': loan['id']});
              toast('Repaid · thank you');
              await onRepaid();
              return false;
            },
          ),
        ] else if (['REQUESTED', 'APPROVED'].contains(loan['status'])) ...[
          const SizedBox(height: 6),
          Text('You can repay once the freight is disbursed after delivery.', style: TextStyle(fontSize: 12, color: context.rc.muted)),
        ],
      ]),
    );
  }
}
