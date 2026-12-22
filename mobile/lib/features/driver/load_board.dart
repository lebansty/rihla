import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/reviews.dart';
import '../../ui/vehicle_picker.dart';
import '../../ui/widgets.dart';
import 'driver_home.dart';
import 'trip_screen.dart';

/// Open loads the driver's vehicle can carry. Accept at the posted price, or bid.
class LoadBoard extends StatelessWidget {
  const LoadBoard({super.key});

  @override
  Widget build(BuildContext context) {
    return RihlaPage(
      back: false,
      title: t(context, 'loadBoard'),
      subtitle: t(context, 'loadBoardSub'),
      actions: [bellButton(context)],
      body: AsyncView<Map>(
        load: () async => await Api.instance.get('/api/driver/loads') as Map,
        builder: (context, data, reload) {
          final loads = (data['loads'] as List?) ?? [];
          final vehicle = (data['vehicle'] as Map?) ?? {};
          final canAccept = data['canAccept'] == true;
          final activeTripId = data['activeTripId'] as String?;
          return ListView(padding: const EdgeInsets.all(16), children: [
            AppCard(
              padding: const EdgeInsets.all(12),
              child: Row(children: [
                Icon(vehicleIcon(vehicle['type'] as String?), color: context.rc.accent),
                const SizedBox(width: 10),
                Expanded(child: Text('${vehicle['label'] ?? 'No vehicle'} · up to ${vehicle['capacityTonnes'] ?? '—'} t', style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading))),
                Chip2('${loads.length}', context.rc.accent),
              ]),
            ),
            if (activeTripId != null) ...[
              const SizedBox(height: 12),
              AppCard(
                color: context.rc.tint,
                onTap: () async {
                  await Navigator.push(context, MaterialPageRoute(builder: (_) => TripScreen(tripId: activeTripId)));
                  reload();
                },
                child: const Row(children: [
                  Icon(Icons.local_shipping_rounded),
                  SizedBox(width: 10),
                  Expanded(child: Text('Finish your current trip before you accept another load. You can still bid.')),
                  Icon(Icons.chevron_right),
                ]),
              ),
            ],
            const SizedBox(height: 12),
            if (loads.isEmpty) EmptyState(icon: Icons.inventory_2_outlined, title: t(context, 'noLoads'), text: t(context, 'noLoadsText')),
            for (final l in loads) Padding(padding: const EdgeInsets.only(bottom: 12), child: LoadCard(load: l as Map, canAccept: canAccept, onChanged: reload)),
          ]);
        },
      ),
    );
  }
}

class LoadCard extends StatelessWidget {
  const LoadCard({super.key, required this.load, required this.canAccept, required this.onChanged});
  final Map load;
  final bool canAccept;
  final Future<void> Function() onChanged;

  String get _cur => load['currency'] as String? ?? 'INR';

  Future<Object?> _accept(BuildContext context) async {
    final ok = await confirm(
      context,
      title: 'Accept this load?',
      text: 'You agree to carry it for ${money(load['priceMinor'] as num?, _cur)}. Rihla pays you after delivery is confirmed.',
      yes: t(context, 'accept'),
    );
    if (!ok) return false;
    final res = await Api.instance.post('/api/loads/${load['id']}/accept') as Map;
    final tripId = (res['redirect'] as String? ?? '').split('/').last;
    toast('Load accepted · head to pickup');
    if (context.mounted && tripId.isNotEmpty) await Navigator.push(context, MaterialPageRoute(builder: (_) => TripScreen(tripId: tripId)));
    onChanged();
    return false; // toast already shown
  }

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    final myBid = load['myBid'] as Map?;
    final activeBids = asInt(load['activeBids']);
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Flexible(child: Text((load['agency'] as Map?)?['name'] as String? ?? '', overflow: TextOverflow.ellipsis, style: TextStyle(color: c.muted, fontSize: 12, fontWeight: FontWeight.w600))),
          const SizedBox(width: 8),
          RatingBadge(rating: load['agencyRating'] as Map?),
          const Spacer(),
          if (activeBids > 0) Chip2('$activeBids bid${activeBids == 1 ? '' : 's'}', RC.info),
        ]),
        const SizedBox(height: 10),
        RouteLine(load['pickupAddress'] as String?, load['dropAddress'] as String?),
        const SizedBox(height: 12),
        Wrap(spacing: 14, runSpacing: 6, children: [
          _Meta(Icons.schedule, dateTime(load['pickupWindowStart'])),
          _Meta(Icons.route_outlined, km(load['distanceMeters'] as num?)),
          _Meta(Icons.scale_outlined, '${load['weightTonnes']} t · ${load['goodsType'] ?? ''}'),
          _Meta(vehicleIcon(load['vehicleType'] as String?), (load['vehicle'] as Map?)?['label'] as String? ?? vehicleLabel(load['vehicleType'] as String?)),
          if (cargoText(load) != null) _Meta(Icons.straighten, cargoText(load)!),
          if (load['deliveryOtpRequired'] == false) const _Meta(Icons.fact_check_outlined, 'No delivery code'),
        ]),
        const Divider(height: 24),
        Row(children: [
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t(context, 'postedPrice'), style: TextStyle(fontSize: 12, color: c.muted)),
            Text(money(load['priceMinor'] as num?, _cur), style: heading(context, size: 22, weight: FontWeight.w800)),
          ]),
          const Spacer(),
          if (myBid != null)
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(t(context, 'yourBid'), style: TextStyle(fontSize: 12, color: c.muted)),
              Text(money(myBid['amountMinor'] as num?, _cur), style: heading(context, size: 17, color: c.accent)),
            ]),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(
            child: OutlinedButton.icon(
              icon: const Icon(Icons.gavel_rounded, size: 20),
              label: Text(myBid == null ? t(context, 'placeBid') : t(context, 'editBid')),
              onPressed: () async {
                final changed = await sheet<bool>(context, BidSheet(load: load, myBid: myBid));
                if (changed == true) onChanged();
              },
            ),
          ),
          const SizedBox(width: 10),
          Expanded(child: ActionButton(label: t(context, 'accept'), icon: Icons.check_rounded, enabled: canAccept, onPressed: () => _accept(context))),
        ]),
      ]),
    );
  }
}

class _Meta extends StatelessWidget {
  const _Meta(this.icon, this.text);
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 16, color: context.rc.muted),
        const SizedBox(width: 4),
        Text(text, style: TextStyle(fontSize: 13, color: context.rc.text)),
      ]);
}

/// Place or change a bid: a stepper around the posted price, the difference, and a note.
class BidSheet extends StatefulWidget {
  const BidSheet({super.key, required this.load, this.myBid});
  final Map load;
  final Map? myBid;
  @override
  State<BidSheet> createState() => _BidSheetState();
}

class _BidSheetState extends State<BidSheet> {
  late final int _posted = asInt(widget.load['priceMinor']);
  late final _amount = TextEditingController(text: major(asInt(widget.myBid?['amountMinor'] ?? _posted)));
  late final _note = TextEditingController(text: widget.myBid?['note'] as String? ?? '');
  String get _cur => widget.load['currency'] as String? ?? 'INR';

  double get _value => double.tryParse(_amount.text) ?? 0;
  int get _step => _posted >= 5000000 ? 1000 : 500; // major units

  void _bump(int dir) => setState(() => _amount.text = (_value + dir * _step).clamp(1, 10000000).toStringAsFixed(0));

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    final diff = (_value * 100).round() - _posted;
    final id = widget.load['id'];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SheetHandle(),
      Text(widget.myBid == null ? t(context, 'placeBid') : t(context, 'editBid'), style: heading(context, size: 20)),
      const SizedBox(height: 4),
      Text('${t(context, 'postedPrice')}: ${money(_posted, _cur)}', style: TextStyle(color: c.muted)),
      const SizedBox(height: 20),
      Row(children: [
        IconButton.filledTonal(onPressed: () => _bump(-1), icon: const Icon(Icons.remove)),
        const SizedBox(width: 10),
        Expanded(
          child: TextField(
            controller: _amount,
            textAlign: TextAlign.center,
            style: heading(context, size: 24),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
            decoration: InputDecoration(prefixText: '$_cur '),
            onChanged: (_) => setState(() {}),
          ),
        ),
        const SizedBox(width: 10),
        IconButton.filledTonal(onPressed: () => _bump(1), icon: const Icon(Icons.add)),
      ]),
      const SizedBox(height: 8),
      Center(
        child: Chip2(
          diff == 0 ? 'Same as posted' : '${diff > 0 ? '+' : '−'}${money(diff.abs(), _cur)} ${diff > 0 ? 'above' : 'below'} posted',
          diff > 0 ? RC.warning : (diff < 0 ? RC.success : c.muted),
        ),
      ),
      const SizedBox(height: 16),
      TextField(controller: _note, maxLength: 200, decoration: InputDecoration(labelText: '${t(context, 'bidNote')} (${t(context, 'optional')})', hintText: 'e.g. Can load tonight')),
      const SizedBox(height: 8),
      const Banner2(text: 'The agency picks a bid. If they choose yours, the trip is yours at that price and Rihla pays you after delivery.'),
      const SizedBox(height: 16),
      ActionButton(
        label: widget.myBid == null ? 'Place bid' : 'Update bid',
        enabled: _value > 0,
        success: widget.myBid == null ? 'Bid placed · the agency will see it' : 'Bid updated',
        onPressed: () async {
          await Api.instance.post('/api/loads/$id/bids', {'amount': _value, if (_note.text.trim().isNotEmpty) 'note': _note.text.trim()});
          if (context.mounted) Navigator.pop(context, true);
          return true;
        },
      ),
      if (widget.myBid != null) ...[
        const SizedBox(height: 10),
        ActionButton(
          label: t(context, 'withdraw'),
          kind: BtnKind.outline,
          success: 'Bid withdrawn',
          onPressed: () async {
            await Api.instance.delete('/api/loads/$id/bids', {'bidId': widget.myBid!['id'] as String});
            if (context.mounted) Navigator.pop(context, true);
            return true;
          },
        ),
      ],
    ]);
  }
}
