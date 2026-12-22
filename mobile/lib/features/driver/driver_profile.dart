import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/reviews.dart';
import '../../ui/trip_widgets.dart';
import '../../ui/vehicle_picker.dart';
import '../../ui/widgets.dart';
import '../auth/auth_widgets.dart';
import '../common/settings.dart';

class DriverProfileScreen extends StatelessWidget {
  const DriverProfileScreen({super.key});

  static const _docNames = {'RC': 'Vehicle registration (RC)', 'LICENCE': 'Driving licence'};

  @override
  Widget build(BuildContext context) {
    return RihlaPage(
      back: false,
      title: t(context, 'profile'),
      body: AsyncView<(Map, Map)>(
        load: () async {
          final r = await Future.wait([Api.instance.get('/api/me'), Api.instance.get('/api/driver/profile')]);
          return (r[0] as Map, r[1] as Map);
        },
        builder: (context, data, reload) {
          final (me, p) = data;
          final user = me['user'] as Map;
          final d = (p['driver'] as Map?) ?? {};
          final vehicle = (d['vehicle'] as Map?) ?? {};
          final requests = ((p['vehicleChangeRequests'] as List?) ?? []).cast<Map>();
          final pending = requests.where((r) => r['status'] == 'PENDING').firstOrNull;
          final docs = ((p['documents'] as List?) ?? []).cast<Map>();
          return ListView(padding: const EdgeInsets.all(16), children: [
            AppCard(
              child: Row(children: [
                CircleAvatar(radius: 28, backgroundColor: context.rc.tint, child: Text((d['name'] as String? ?? '?').substring(0, 1).toUpperCase(), style: heading(context, size: 22, color: context.rc.accent))),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(d['name'] as String? ?? '', style: heading(context, size: 18)),
                    Text(user['phone'] as String? ?? '', style: TextStyle(color: context.rc.text)),
                    if ((d['companyName'] as String?)?.isNotEmpty == true) Text(d['companyName'] as String, style: TextStyle(color: context.rc.muted)),
                  ]),
                ),
                StatusChip(verificationStatus, d['verificationStatus'] as String?),
              ]),
            ),
            SectionTitle(t(context, 'vehicle')),
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  Icon(vehicleIcon(vehicle['type'] as String?), color: context.rc.accent, size: 30),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(vehicle['label'] as String? ?? '—', style: heading(context, size: 16)),
                      Text('${d['vehicleNumber'] ?? ''} · up to ${vehicle['capacityTonnes'] ?? '—'} t', style: TextStyle(color: context.rc.text)),
                    ]),
                  ),
                ]),
                const SizedBox(height: 4),
                InfoRow('Licence', d['licenceNumber'] as String? ?? '—'),
                const SizedBox(height: 8),
                if (pending != null)
                  Banner2(text: 'Change to ${vehicleLabel(pending['vehicleType'] as String?)} (${pending['vehicleNumber']}) is waiting for Rihla to approve.', color: RC.warning, icon: Icons.hourglass_top)
                else
                  OutlinedButton.icon(
                    icon: const Icon(Icons.swap_horiz),
                    label: Text(t(context, 'changeVehicle')),
                    onPressed: () async {
                      final sent = await sheet<bool>(context, const VehicleChangeSheet());
                      if (sent == true) reload();
                    },
                  ),
                for (final r in requests.where((r) => r['status'] == 'REJECTED').take(1))
                  Padding(padding: const EdgeInsets.only(top: 8), child: Banner2(text: 'Last change request was rejected${r['reason'] != null ? ': ${r['reason']}' : '.'}', color: RC.danger, icon: Icons.info_outline)),
              ]),
            ),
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
                      Icon(doc['verifiedAt'] != null ? Icons.verified : Icons.schedule, color: doc['verifiedAt'] != null ? RC.success : context.rc.muted, size: 20),
                    ]),
                  ),
                if (docs.isEmpty) Text('No documents.', style: TextStyle(color: context.rc.muted)),
              ]),
            ),
            SectionTitle(t(context, 'reviews'), trailing: RatingBadge(rating: p['rating'] as Map?, size: 14)),
            AppCard(child: ReviewList(reviews: (p['reviews'] as List?) ?? [])),
            SectionTitle('Settings'),
            const SettingsCard(),
            const SizedBox(height: 24),
          ]);
        },
      ),
    );
  }
}

/// Ask Rihla to switch vehicle (new type + number + RC). An admin approves it on the website.
class VehicleChangeSheet extends StatefulWidget {
  const VehicleChangeSheet({super.key});
  @override
  State<VehicleChangeSheet> createState() => _VehicleChangeSheetState();
}

class _VehicleChangeSheetState extends State<VehicleChangeSheet> {
  String? _type;
  String? _rc;
  final _plate = TextEditingController();

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SheetHandle(),
      Text(t(context, 'changeVehicle'), style: heading(context, size: 20)),
      const SizedBox(height: 4),
      Text('Rihla checks the new RC before the change applies.', style: TextStyle(color: context.rc.muted)),
      const SizedBox(height: 16),
      VehicleField(value: _type, onChanged: (v) => setState(() => _type = v), label: 'New vehicle type'),
      const SizedBox(height: 12),
      TextField(controller: _plate, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Vehicle number'), onChanged: (_) => setState(() {})),
      const SizedBox(height: 12),
      DocPicker(label: 'New RC document', path: _rc, onPicked: (p) => setState(() => _rc = p)),
      const SizedBox(height: 16),
      ActionButton(
        label: 'Send for approval',
        enabled: _type != null && _plate.text.trim().length >= 4 && _rc != null,
        success: 'Request sent · Rihla will review it',
        onPressed: () async {
          await Api.instance.multipart('/api/driver/vehicle-change', {'vehicleType': _type!, 'vehicleNumber': _plate.text.trim().toUpperCase()}, {'rcDoc': _rc!});
          if (context.mounted) Navigator.pop(context, true);
          return true;
        },
      ),
    ]);
  }
}

