import 'package:flutter/material.dart';

import '../core/format.dart';
import '../core/theme.dart';
import 'widgets.dart';

IconData vehicleIcon(String? value) {
  final v = value ?? '';
  if (v.startsWith('FORKLIFT')) return Icons.forklift;
  if (v.startsWith('CRANE') || v.contains('BOOM') || v.contains('CRANE')) return Icons.precision_manufacturing_outlined;
  if (v.contains('CHILLER') || v.contains('REEFER')) return Icons.ac_unit_rounded;
  if (v.startsWith('FT')) return Icons.view_in_ar_outlined;
  return Icons.local_shipping_outlined;
}

/// A field that opens the 37-type catalogue, grouped by size, in a bottom sheet.
class VehicleField extends StatelessWidget {
  const VehicleField({super.key, required this.value, required this.onChanged, this.label = 'Vehicle type', this.minCapacity});
  final String? value;
  final ValueChanged<String> onChanged;
  final String label;
  /// Hide vehicles that cannot carry this many tonnes.
  final double? minCapacity;

  @override
  Widget build(BuildContext context) {
    final v = vehicleOf(value);
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () async {
        final picked = await sheet<String>(context, _VehicleSheet(selected: value, minCapacity: minCapacity));
        if (picked != null) onChanged(picked);
      },
      child: InputDecorator(
        decoration: InputDecoration(labelText: label, prefixIcon: Icon(vehicleIcon(value)), suffixIcon: const Icon(Icons.expand_more)),
        isEmpty: v == null,
        child: v == null ? null : Text('${v.label} · up to ${v.capacity.toStringAsFixed(0)} t', style: TextStyle(color: context.rc.heading)),
      ),
    );
  }
}

class _VehicleSheet extends StatefulWidget {
  const _VehicleSheet({this.selected, this.minCapacity});
  final String? selected;
  final double? minCapacity;
  @override
  State<_VehicleSheet> createState() => _VehicleSheetState();
}

class _VehicleSheetState extends State<_VehicleSheet> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    final list = vehicleTypes.where((v) => (widget.minCapacity == null || v.capacity >= widget.minCapacity!) && v.label.toLowerCase().contains(_q.toLowerCase())).toList();
    final groups = <String, List<VehicleType>>{};
    for (final v in list) {
      groups.putIfAbsent(v.group, () => []).add(v);
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SheetHandle(),
      Text('Choose a vehicle', style: heading(context, size: 20)),
      const SizedBox(height: 12),
      TextField(decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search, e.g. reefer or 20 ft'), onChanged: (v) => setState(() => _q = v)),
      for (final g in groups.entries) ...[
        Padding(padding: const EdgeInsets.fromLTRB(4, 18, 4, 8), child: Text(g.key.toUpperCase(), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: .8, color: c.muted))),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final v in g.value)
            ChoiceChip(
              avatar: Icon(vehicleIcon(v.value), size: 18),
              label: Text(v.label.split(' · ').last),
              selected: v.value == widget.selected,
              onSelected: (_) => Navigator.pop(context, v.value),
            ),
        ]),
      ],
      if (groups.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Text('No vehicle matches.', textAlign: TextAlign.center)),
    ]);
  }
}
