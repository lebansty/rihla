import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'theme.dart';

// ---------------------------------------------------------------- bidi

/// Keeps numbers, dates and phone numbers left-to-right inside Arabic (RTL) text.
String ltr(String s) => s.startsWith('\u2066') && s.endsWith('\u2069') ? s : '\u2066$s\u2069';

// ---------------------------------------------------------------- money

const _locales = {'INR': 'en_IN', 'AED': 'en_AE', 'SAR': 'en_SA'};

/// Same rules as the website's `formatMoney`: amounts arrive in minor units (paise, fils, halalas).
String money(num? minor, String? currency, {bool decimals = false}) {
  final cur = _locales.containsKey(currency) ? currency! : 'INR';
  final f = NumberFormat.currency(locale: _locales[cur], name: cur, symbol: cur == 'INR' ? '₹' : '$cur ', decimalDigits: decimals ? 2 : 0);
  return ltr(f.format((minor ?? 0) / 100));
}

/// Major units as a plain number for inputs, e.g. 45000.
String major(num minor) => (minor / 100).toStringAsFixed(minor % 100 == 0 ? 0 : 2);

int asInt(dynamic v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;
double asDouble(dynamic v) => v is num ? v.toDouble() : double.tryParse('$v') ?? 0;

// ---------------------------------------------------------------- dates

DateTime? parseDate(dynamic v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;

String dateTime(dynamic v) {
  final d = parseDate(v);
  return d == null ? '—' : ltr(DateFormat('d MMM, h:mm a').format(d));
}

String dateOnly(dynamic v) {
  final d = parseDate(v);
  return d == null ? '—' : ltr(DateFormat('d MMM yyyy').format(d));
}

String timeAgo(dynamic v) {
  final d = parseDate(v);
  if (d == null) return '';
  final diff = DateTime.now().difference(d);
  if (diff.inMinutes < 1) return 'just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
  if (diff.inHours < 24) return '${diff.inHours} h ago';
  if (diff.inDays < 7) return '${diff.inDays} d ago';
  return DateFormat('d MMM').format(d);
}

String km(num? meters) => meters == null ? '—' : ltr('${(meters / 1000).toStringAsFixed(meters >= 100000 ? 0 : 1)} km');

String duration(num? seconds) {
  if (seconds == null) return '—';
  final h = seconds ~/ 3600, m = (seconds % 3600) ~/ 60;
  return ltr(h > 0 ? '${h}h ${m}m' : '${m}m');
}

// ---------------------------------------------------------------- statuses (same labels as src/components/status.tsx)

class StatusStyle {
  const StatusStyle(this.label, this.color);
  final String label;
  final Color color;
}

const tripStatus = <String, StatusStyle>{
  'AWAITING_PAYMENT': StatusStyle('Awaiting payment', Color(0xFFB45309)),
  'POSTED': StatusStyle('Posted', Color(0xFF64748B)),
  'ACCEPTED': StatusStyle('Driver assigned', Color(0xFF4F46E5)),
  'AT_PICKUP': StatusStyle('At pickup', Color(0xFFD97706)),
  'IN_TRANSIT': StatusStyle('In transit', RC.teal),
  'AT_DROP': StatusStyle('At drop', Color(0xFF7C3AED)),
  'DELIVERED': StatusStyle('Delivered', Color(0xFF0284C7)),
  'POD_VERIFIED': StatusStyle('POD verified', Color(0xFF059669)),
  'CLOSED': StatusStyle('Closed', Color(0xFF047857)),
  'CANCELLED': StatusStyle('Cancelled', Color(0xFFA1A1AA)),
  'DISPUTED': StatusStyle('Disputed', RC.danger),
};

const bidStatus = <String, StatusStyle>{
  'ACTIVE': StatusStyle('Open', Color(0xFF4F46E5)),
  'AWARD_PENDING_PAYMENT': StatusStyle('Awarding — payment pending', RC.warning),
  'AWARDED': StatusStyle('Won', RC.success),
  'LOST': StatusStyle('Not chosen', Color(0xFF71717A)),
  'WITHDRAWN': StatusStyle('Withdrawn', Color(0xFF71717A)),
};

const payoutStatus = <String, StatusStyle>{
  'PENDING': StatusStyle('Pending', RC.warning),
  'PROCESSING': StatusStyle('Processing', RC.info),
  'PAID': StatusStyle('Paid by Rihla', RC.success),
  'FAILED': StatusStyle('Failed', RC.danger),
};

const drawdownStatus = <String, StatusStyle>{
  'REQUESTED': StatusStyle('Requested', RC.warning),
  'APPROVED': StatusStyle('Approved', RC.info),
  'DRIVER_PAID': StatusStyle('Disbursed', Color(0xFF4F46E5)),
  'DUE': StatusStyle('Due', RC.warning),
  'REPAID': StatusStyle('Repaid', RC.success),
  'OVERDUE': StatusStyle('Overdue', RC.danger),
  'CANCELLED': StatusStyle('Cancelled', Color(0xFF71717A)),
  'REJECTED': StatusStyle('Rejected', RC.danger),
};

const verificationStatus = <String, StatusStyle>{
  'PENDING': StatusStyle('Pending verification', RC.warning),
  'VERIFIED': StatusStyle('Verified', RC.success),
  'REJECTED': StatusStyle('Rejected', RC.danger),
};

StatusStyle styleOf(Map<String, StatusStyle> map, String? status) => map[status] ?? StatusStyle(status ?? '—', RC.muted);

const activeTripStatuses = ['ACCEPTED', 'AT_PICKUP', 'IN_TRANSIT', 'AT_DROP'];

// ---------------------------------------------------------------- vehicles (same as src/modules/fleet/vehicleTypes.ts)

class VehicleType {
  const VehicleType(this.value, this.label, this.group, this.capacity);
  final String value, label, group;
  final double capacity;
}

const _bodies = {'OPEN': 'Open body', 'COVERED': 'Covered body', 'CHILLER': 'Chiller (cooler)', 'REEFER': 'Reefer (refrigerated)', 'BOOM': 'Boom truck', 'BREAKDOWN': 'Breakdown truck'};

List<VehicleType> _tons(int t, List<String> bodies) => [for (final b in bodies) VehicleType('T${t}_$b', '$t ton · ${_bodies[b]}', '$t Ton', t.toDouble())];

final List<VehicleType> vehicleTypes = [
  ..._tons(1, ['OPEN', 'COVERED']),
  ..._tons(3, ['OPEN', 'COVERED', 'CHILLER', 'REEFER', 'BOOM', 'BREAKDOWN']),
  ..._tons(5, ['OPEN', 'COVERED', 'CHILLER', 'REEFER', 'BOOM', 'BREAKDOWN']),
  ..._tons(7, ['OPEN', 'COVERED', 'CHILLER', 'REEFER', 'BOOM', 'BREAKDOWN']),
  ..._tons(10, ['OPEN', 'COVERED', 'CHILLER', 'REEFER']),
  const VehicleType('FT20_CONTAINER', '20 ft · Container truck', '20 Feet', 20),
  const VehicleType('FT20_COVERED', '20 ft · Covered body', '20 Feet', 20),
  const VehicleType('FT20_CHILLER', '20 ft · Chiller (cooler)', '20 Feet', 20),
  const VehicleType('FT20_REEFER', '20 ft · Reefer (refrigerated)', '20 Feet', 20),
  const VehicleType('FT40_CONTAINER_TRAILER', '40 ft · Container trailer', '40 Feet', 30),
  const VehicleType('FT40_FLATBED', '40 ft · Flat bed container', '40 Feet', 30),
  const VehicleType('FT40_SIDE_CURTAIN', '40 ft · Side curtain container', '40 Feet', 30),
  const VehicleType('FT40_TRAILER_CRANE', '40 ft · Container trailer with crane', '40 Feet', 30),
  const VehicleType('FORKLIFT_3T', 'Forklift · 3 ton', 'Forklift', 3),
  const VehicleType('FORKLIFT_5T', 'Forklift · 5 ton', 'Forklift', 5),
  const VehicleType('FORKLIFT_7T', 'Forklift · 7 ton', 'Forklift', 7),
  const VehicleType('CRANE_100T', 'Crane · 100 ton', 'Crane', 100),
  const VehicleType('CRANE_200T', 'Crane · 200 ton', 'Crane', 200),
];

VehicleType? vehicleOf(String? value) => vehicleTypes.where((v) => v.value == value).firstOrNull;
String vehicleLabel(String? value) => ltr(vehicleOf(value)?.label ?? (value ?? '—'));

// ---------------------------------------------------------------- phones

class Dial {
  const Dial(this.code, this.country, this.flag, this.digits);
  final String code, country, flag;
  final int digits;
}

const dials = [Dial('+91', 'IN', '🇮🇳', 10), Dial('+971', 'AE', '🇦🇪', 9), Dial('+966', 'SA', '🇸🇦', 9)];

/// E.164 from a dial code and what the user typed (spaces and a leading 0 removed).
String joinPhone(String dial, String local) {
  var digits = local.replaceAll(RegExp(r'\D'), '');
  if (digits.startsWith('0')) digits = digits.substring(1);
  return '$dial$digits';
}

final emailRe = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

/// Optional cargo size and piece count from a load, e.g. "4 × 2.2 × 1.8 m · 24 pieces"; null when none were given.
String? cargoText(Map load) {
  String f(Object? v) => v == null ? '?' : ((v as num) == v.roundToDouble() ? '${v.toInt()}' : '${(v * 100).round() / 100}');
  final dims = [load['lengthM'], load['widthM'], load['heightM']];
  final parts = <String>[
    if (dims.any((d) => d != null)) '${dims.map(f).join(' × ')} m (L × W × H)',
    if (load['pieces'] != null) '${load['pieces']} piece${load['pieces'] == 1 ? '' : 's'}',
  ];
  return parts.isEmpty ? null : parts.join(' · ');
}
