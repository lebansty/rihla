import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';

/// Pay Later key facts + the OTP that accepts them. Pops with the 6-digit code, or null.
class KeyFactsSheet extends StatefulWidget {
  const KeyFactsSheet({super.key, required this.keyFacts, required this.currency, this.title = 'Pay Later key facts'});
  final Map keyFacts;
  final String currency;
  final String title;
  @override
  State<KeyFactsSheet> createState() => _KeyFactsSheetState();
}

class _KeyFactsSheetState extends State<KeyFactsSheet> {
  String? _sentTo;
  bool _sent = false;
  String _code = '';

  @override
  Widget build(BuildContext context) {
    final k = widget.keyFacts;
    final cur = widget.currency;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SheetHandle(),
      Row(children: [Expanded(child: Text(widget.title, style: heading(context, size: 20))), const SimulatedPill()]),
      const SizedBox(height: 6),
      Text('Demo Finance Partner pays Rihla for this load after delivery. You repay the partner by the due date.', style: TextStyle(color: context.rc.text)),
      const SizedBox(height: 12),
      AppCard(
        child: Column(children: [
          InfoRow('Freight (paid to Rihla)', money(k['principalMinor'] as num?, cur)),
          InfoRow('Finance fee (${(asInt(k['feeBps']) / 100).toStringAsFixed(2)}%)', money(k['feeMinor'] as num?, cur)),
          const Divider(height: 16),
          InfoRow('You repay', money(k['totalRepayableMinor'] as num?, cur), bold: true),
          InfoRow('Tenor', '${k['tenorDays']} days after delivery'),
          if (k['indicativeDueDate'] != null) InfoRow('Due around', dateOnly(k['indicativeDueDate'])),
          if (k['lateFeeBpsPerMonth'] != null) InfoRow('Late fee', '${(asInt(k['lateFeeBpsPerMonth']) / 100).toStringAsFixed(2)}% per month'),
        ]),
      ),
      const SizedBox(height: 16),
      if (!_sent)
        ActionButton(
          label: 'I accept · send me a code',
          success: 'Code sent',
          onPressed: () async {
            final r = await Api.instance.post('/api/loads/key-facts/otp') as Map;
            setState(() {
              _sent = true;
              _sentTo = r['sentTo'] as String?;
            });
            return true;
          },
        )
      else ...[
        Text('Enter the 6-digit code sent to ${_sentTo ?? 'your phone'}', style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading)),
        const SizedBox(height: 10),
        OtpField(length: 6, onChanged: (v) => setState(() => _code = v)),
        const SizedBox(height: 14),
        FilledButton(onPressed: _code.length == 6 ? () => Navigator.pop(context, _code) : null, child: const Text('Accept key facts')),
      ],
    ]);
  }
}
