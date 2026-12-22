import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/route_map.dart';
import '../../ui/vehicle_picker.dart';
import '../../ui/widgets.dart';
import '../auth/auth_widgets.dart' show StepBar;
import 'agency_home.dart' show CreditCard;
import 'key_facts.dart';

class Place {
  const Place(this.label, this.lat, this.lng);
  final String label;
  final double lat, lng;
}

/// Post a load: Route → Time → Goods → Price → Payment → Review.
class PostLoadScreen extends StatefulWidget {
  const PostLoadScreen({super.key});
  @override
  State<PostLoadScreen> createState() => _PostLoadScreenState();
}

class _PostLoadScreenState extends State<PostLoadScreen> {
  static const _titles = ['Route', 'Pickup time', 'Goods', 'Price', 'Payment', 'Review'];
  int _step = 0;
  Map? _options;
  Object? _error;

  Place? _pickup, _drop;
  Map? _route; // {distanceMeters, durationSeconds, geometry}
  bool _routing = false;

  DateTime _date = DateTime.now().add(const Duration(days: 1));
  TimeOfDay _from = const TimeOfDay(hour: 9, minute: 0);
  TimeOfDay _to = const TimeOfDay(hour: 12, minute: 0);

  final _goods = TextEditingController();
  final _weight = TextEditingController();
  String? _vehicle;
  final _price = TextEditingController();
  final _len = TextEditingController();
  final _wid = TextEditingController();
  final _hei = TextEditingController();
  final _pieces = TextEditingController();
  bool _deliveryCode = true;

  String _method = 'DIRECT';
  int _tenor = 30;

  @override
  void initState() {
    super.initState();
    _loadOptions();
  }

  Future<void> _loadOptions() async {
    try {
      final o = await Api.instance.get('/api/agency/post-options') as Map;
      setState(() {
        _options = o;
        _error = null;
        if (o['credit'] != null) _method = 'PAY_LATER';
        final tenors = ((o['credit'] as Map?)?['allowedTenors'] as List?)?.cast<num>();
        if (tenors != null && tenors.isNotEmpty) _tenor = tenors.first.toInt();
      });
    } catch (e) {
      setState(() => _error = e);
    }
  }

  String get _cur => (_options?['payment'] as Map?)?['currency'] as String? ?? 'INR';
  String get _cc => (_options?['countryCode'] as String? ?? 'IN').toLowerCase();
  Map? get _credit => _options?['credit'] as Map?;
  double get _weightT => double.tryParse(_weight.text) ?? 0;
  double? _m(TextEditingController c) => c.text.trim().isEmpty ? null : double.tryParse(c.text.trim());
  int? get _piecesN => _pieces.text.trim().isEmpty ? null : int.tryParse(_pieces.text.trim());
  bool get _dimsOk => [_len, _wid, _hei].every((c) => c.text.trim().isEmpty || ((_m(c) ?? 0) > 0 && (_m(c) ?? 0) <= 30)) && (_pieces.text.trim().isEmpty || (_piecesN ?? 0) > 0);
  Map get _cargo => {'lengthM': _m(_len), 'widthM': _m(_wid), 'heightM': _m(_hei), 'pieces': _piecesN};
  double get _priceMajor => double.tryParse(_price.text) ?? 0;
  int get _priceMinor => (_priceMajor * 100).round();

  DateTime _at(TimeOfDay t) => DateTime(_date.year, _date.month, _date.day, t.hour, t.minute);
  DateTime get _start => _at(_from);
  DateTime get _end => _at(_to);

  String? get _payLaterProblem {
    final c = _credit;
    if (c == null) return 'Pay Later is not enabled for your company yet. Rihla sets a credit limit for you.';
    if (c['currency'] != _cur) return 'Your credit line is in ${c['currency']}.';
    if (_priceMinor > asInt(c['bookableMinor'])) return 'The price is more than your available credit (${money(c['bookableMinor'] as num?, _cur)}).';
    return null;
  }

  bool get _canNext => switch (_step) {
        0 => _pickup != null && _drop != null && _route != null,
        1 => _end.isAfter(_start) && _start.isAfter(DateTime.now()),
        2 => _goods.text.trim().length >= 2 && _weightT > 0 && _vehicle != null && _weightT <= (vehicleOf(_vehicle)?.capacity ?? 0) && _dimsOk,
        3 => _priceMajor > 0,
        4 => _method != 'PAY_LATER' || _payLaterProblem == null,
        _ => true,
      };

  Future<void> _pickPlace(bool pickup, Place? p) async {
    if (p == null) {
      setState(() {
        if (pickup) {
          _pickup = null;
        } else {
          _drop = null;
        }
        _route = null;
      });
      return;
    }
    setState(() {
      if (pickup) {
        _pickup = p;
      } else {
        _drop = p;
      }
      _route = null;
    });
    if (_pickup != null && _drop != null) {
      setState(() => _routing = true);
      try {
        final r = await Api.instance.get('/api/geo/route', {'from': '${_pickup!.lat},${_pickup!.lng}', 'to': '${_drop!.lat},${_drop!.lng}'}) as Map;
        setState(() => _route = r);
      } catch (e) {
        toast(errorText(e), error: true);
      } finally {
        if (mounted) setState(() => _routing = false);
      }
    }
  }

  Map get _previewLoad => {
        'pickupLat': _pickup!.lat,
        'pickupLng': _pickup!.lng,
        'dropLat': _drop!.lat,
        'dropLng': _drop!.lng,
        'routeGeometry': _route?['geometry'] ?? [],
      };

  Future<Object?> _submit() async {
    String? keyFactsOtp;
    if (_method == 'PAY_LATER') {
      final kf = await Api.instance.post('/api/loads/key-facts', {
        'price': _priceMajor,
        'tenorDays': _tenor,
        'pickupDate': _start.toUtc().toIso8601String(),
        'durationSeconds': asInt(_route?['durationSeconds']),
      }) as Map;
      if (!mounted) return false;
      keyFactsOtp = await sheet<String>(context, KeyFactsSheet(keyFacts: kf, currency: kf['currency'] as String? ?? _cur));
      if (keyFactsOtp == null) return false;
    }
    await Api.instance.post('/api/loads', {
      'pickup': {'address': _pickup!.label, 'lat': _pickup!.lat, 'lng': _pickup!.lng},
      'drop': {'address': _drop!.label, 'lat': _drop!.lat, 'lng': _drop!.lng},
      'pickupWindowStart': _start.toUtc().toIso8601String(),
      'pickupWindowEnd': _end.toUtc().toIso8601String(),
      'goodsType': _goods.text.trim(),
      'weightTonnes': _weightT,
      'vehicleType': _vehicle,
      if (_m(_len) != null) 'lengthM': _m(_len),
      if (_m(_wid) != null) 'widthM': _m(_wid),
      if (_m(_hei) != null) 'heightM': _m(_hei),
      'pieces': ?_piecesN,
      'deliveryOtpRequired': _deliveryCode,
      'price': _priceMajor,
      'paymentMethod': _method,
      if (_method == 'PAY_LATER') 'tenorDays': _tenor,
      'keyFactsOtp': ?keyFactsOtp,
    }) as Map;
    toast('Load posted · drivers can see it now');
    if (mounted) {
      await Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => const _Posted()), result: true);
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    if (_options == null) {
      return RihlaPage(title: t(context, 'postLoad'), body: _error == null ? const LoadingList() : ErrorState(message: errorText(_error!), onRetry: _loadOptions));
    }
    return PopScope(
      canPop: _step == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _step--);
      },
      child: RihlaPage(
        title: t(context, 'postLoad'),
        subtitle: 'Step ${_step + 1} of 6 · ${_titles[_step]}',
        body: ListView(padding: const EdgeInsets.all(20), children: [
          StepBar(step: _step, total: 6),
          const SizedBox(height: 20),
          ..._body(context),
          const SizedBox(height: 24),
          if (_step < 5)
            FilledButton(onPressed: _canNext ? () => setState(() => _step++) : null, child: Text(t(context, 'next')))
          else
            ActionButton(label: 'Post load', icon: Icons.publish_rounded, onPressed: _submit),
          if (_step > 0) TextButton(onPressed: () => setState(() => _step--), child: Text(t(context, 'back'), style: TextStyle(color: context.rc.muted))),
        ]),
      ),
    );
  }

  List<Widget> _body(BuildContext context) {
    final c = context.rc;
    switch (_step) {
      case 0:
        return [
          _PlaceField(icon: Icons.trip_origin, color: c.accent, label: 'Pickup location', cc: _cc, place: _pickup, onChanged: (p) => _pickPlace(true, p)),
          const SizedBox(height: 12),
          _PlaceField(icon: Icons.flag_rounded, color: c.amber, label: 'Drop location', cc: _cc, place: _drop, onChanged: (p) => _pickPlace(false, p)),
          const SizedBox(height: 16),
          if (_routing) const Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator())),
          if (_route != null) ...[
            RouteMap(load: _previewLoad, height: 200),
            const SizedBox(height: 10),
            Row(children: [
              Chip2(km(_route!['distanceMeters'] as num?), c.accent, icon: Icons.route_outlined),
              const SizedBox(width: 8),
              Chip2('~${duration(_route!['durationSeconds'] as num?)}', c.accent, icon: Icons.schedule),
            ]),
          ],
        ];
      case 1:
        return [
          AppCard(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Column(children: [
              ListTile(
                leading: const Icon(Icons.event),
                title: const Text('Pickup date'),
                trailing: Text(dateOnly(_date.toIso8601String()), style: heading(context, size: 15)),
                onTap: () async {
                  final d = await showDatePicker(context: context, initialDate: _date, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 90)));
                  if (d != null) setState(() => _date = d);
                },
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.schedule),
                title: const Text('From'),
                trailing: Text(_from.format(context), style: heading(context, size: 15)),
                onTap: () async {
                  final tm = await showTimePicker(context: context, initialTime: _from);
                  if (tm != null) setState(() => _from = tm);
                },
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.schedule_outlined),
                title: const Text('To'),
                trailing: Text(_to.format(context), style: heading(context, size: 15)),
                onTap: () async {
                  final tm = await showTimePicker(context: context, initialTime: _to);
                  if (tm != null) setState(() => _to = tm);
                },
              ),
            ]),
          ),
          const SizedBox(height: 10),
          if (!_end.isAfter(_start)) const Banner2(text: 'The end of the pickup window must be after the start.', color: RC.danger)
          else if (!_start.isAfter(DateTime.now())) const Banner2(text: 'Choose a pickup time in the future.', color: RC.danger)
          else Banner2(text: 'Drivers arrive between ${_from.format(context)} and ${_to.format(context)} on ${dateOnly(_date.toIso8601String())}.'),
        ];
      case 2:
        final cap = vehicleOf(_vehicle)?.capacity;
        return [
          TextField(controller: _goods, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'What are you sending?', hintText: 'e.g. Cement bags, FMCG cartons'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          TextField(
            controller: _weight,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
            decoration: InputDecoration(labelText: 'Weight', suffixText: 'tonnes', errorText: cap != null && _weightT > cap ? 'Too heavy for this vehicle — choose a bigger vehicle or lower the weight' : null),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 12),
          VehicleField(value: _vehicle, minCapacity: _weightT > 0 ? _weightT : null, label: 'Vehicle needed', onChanged: (v) => setState(() => _vehicle = v)),
          const SizedBox(height: 10),
          const Banner2(text: 'Only drivers whose vehicle can carry this load will see it.'),
          SectionTitle('${t(context, 'cargoSize')} (${t(context, 'optional')})'),
          Row(children: [
            for (final (ctl, label) in [(_len, 'Length'), (_wid, 'Width'), (_hei, 'Height')]) ...[
              Expanded(
                child: TextField(
                  controller: ctl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
                  decoration: InputDecoration(labelText: label, suffixText: 'm', errorText: ctl.text.trim().isNotEmpty && !((_m(ctl) ?? 0) > 0 && (_m(ctl) ?? 0) <= 30) ? '0–30' : null),
                  onChanged: (_) => setState(() {}),
                ),
              ),
              if (label != 'Height') const SizedBox(width: 8),
            ],
          ]),
          const SizedBox(height: 12),
          TextField(
            controller: _pieces,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: const InputDecoration(labelText: 'Number of pieces / packages', hintText: 'e.g. 24'),
            onChanged: (_) => setState(() {}),
          ),
          SectionTitle(t(context, 'deliveryCheck')),
          _PayOption(
            selected: _deliveryCode,
            icon: Icons.password_rounded,
            title: 'Delivery code',
            sub: 'Recommended. You give the receiver a 4-digit code; the driver enters it with the delivery photo.',
            onTap: () => setState(() => _deliveryCode = true),
          ),
          const SizedBox(height: 10),
          _PayOption(
            selected: !_deliveryCode,
            icon: Icons.fact_check_outlined,
            title: 'No code',
            sub: 'The driver completes delivery with a photo of the signed delivery note. You still confirm before Rihla pays.',
            onTap: () => setState(() => _deliveryCode = false),
          ),
        ];
      case 3:
        return [
          TextField(
            controller: _price,
            autofocus: true,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
            style: heading(context, size: 26),
            decoration: InputDecoration(labelText: 'Freight price', prefixText: '$_cur '),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 12),
          const Banner2(text: 'Drivers can accept this price straight away or bid. You choose the bid you like. The money always goes through Rihla.'),
          if (_route != null && _priceMajor > 0) ...[
            const SizedBox(height: 12),
            Text('≈ ${money((_priceMinor / (asInt(_route!['distanceMeters']) / 1000)).round(), _cur, decimals: true)} per km', style: TextStyle(color: c.muted)),
          ],
        ];
      case 4:
        final problem = _payLaterProblem;
        final tenors = ((_credit?['allowedTenors'] as List?) ?? [30, 45, 60]).cast<num>();
        return [
          if (_credit != null) ...[CreditCard(credit: _credit!), const SizedBox(height: 12)],
          _PayOption(
            selected: _method == 'PAY_LATER',
            enabled: problem == null,
            icon: Icons.schedule_send_outlined,
            title: 'Rihla Pay Later',
            sub: problem ?? 'Demo Finance Partner pays Rihla after delivery. You repay in $_tenor days.',
            onTap: () => setState(() => _method = 'PAY_LATER'),
          ),
          if (_method == 'PAY_LATER') ...[
            const SizedBox(height: 10),
            Wrap(spacing: 8, children: [
              for (final d in tenors) ChoiceChip(label: Text('${d.toInt()} days'), selected: _tenor == d.toInt(), onSelected: (_) => setState(() => _tenor = d.toInt())),
            ]),
          ],
          const SizedBox(height: 10),
          _PayOption(
            selected: _method == 'DIRECT',
            icon: Icons.account_balance_outlined,
            title: 'Pay Rihla now',
            sub: 'You pay ${money(_priceMinor, _cur)} to Rihla. Rihla pays the driver after delivery.',
            onTap: () => setState(() => _method = 'DIRECT'),
          ),
          const SizedBox(height: 12),
          const Align(alignment: AlignmentDirectional.centerStart, child: SimulatedPill()),
        ];
      default:
        final method = {'DIRECT': 'Pay Rihla now', 'PAY_LATER': 'Rihla Pay Later · $_tenor days'}[_method]!;
        return [
          if (_route != null) ...[RouteMap(load: _previewLoad, height: 170), const SizedBox(height: 12)],
          AppCard(
            child: Column(children: [
              InfoRow('Pickup', _pickup!.label),
              InfoRow('Drop', _drop!.label),
              InfoRow('Distance', '${km(_route?['distanceMeters'] as num?)} · ~${duration(_route?['durationSeconds'] as num?)}'),
              InfoRow('Pickup window', '${dateTime(_start.toIso8601String())} – ${_to.format(context)}'),
              InfoRow('Goods', '${_goods.text.trim()} · $_weightT t'),
              InfoRow('Vehicle', vehicleLabel(_vehicle)),
              if (cargoText(_cargo) != null) InfoRow(t(context, 'cargoSize'), cargoText(_cargo)!),
              InfoRow(t(context, 'deliveryCheck'), _deliveryCode ? 'Delivery code' : 'No code (photo only)'),
              InfoRow('Payment', method),
              const Divider(height: 18),
              InfoRow('Price', money(_priceMinor, _cur), bold: true),
            ]),
          ),
          if (_method == 'PAY_LATER') ...[const SizedBox(height: 12), const Banner2(text: 'Next you see the key facts and confirm them with a code.')],
        ];
    }
  }
}

class _PayOption extends StatelessWidget {
  const _PayOption({required this.selected, required this.icon, required this.title, required this.sub, required this.onTap, this.enabled = true});
  final bool selected, enabled;
  final IconData icon;
  final String title, sub;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    return Opacity(
      opacity: enabled ? 1 : .55,
      child: Container(
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: selected ? c.accent : c.border, width: selected ? 2 : 1), color: selected ? c.tint : c.card),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: enabled ? onTap : null,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(icon, color: c.accent),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, style: heading(context, size: 15)),
                  const SizedBox(height: 2),
                  Text(sub, style: TextStyle(fontSize: 13, color: enabled ? c.text : RC.danger)),
                ]),
              ),
              Icon(selected ? Icons.radio_button_checked : Icons.radio_button_off, color: selected ? c.accent : c.muted),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Pickup / drop field: type in the field, results appear right under it, and the chosen address stays in the field.
/// Searches through our /api/geo/search proxy (Nominatim), limited to the agency's country.
class _PlaceField extends StatefulWidget {
  const _PlaceField({required this.icon, required this.color, required this.label, required this.cc, required this.place, required this.onChanged});
  final IconData icon;
  final Color color;
  final String label, cc;
  final Place? place;
  final ValueChanged<Place?> onChanged;
  @override
  State<_PlaceField> createState() => _PlaceFieldState();
}

class _PlaceFieldState extends State<_PlaceField> {
  late final _ctl = TextEditingController(text: widget.place?.label ?? '');
  final _focus = FocusNode();
  Timer? _debounce;
  List<Place> _results = [];
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (_focus.hasFocus) {
        // Select the address so typing replaces it.
        _ctl.selection = TextSelection(baseOffset: 0, extentOffset: _ctl.text.length);
      } else {
        // Left without choosing: show the chosen address again.
        setState(() {
          _ctl.text = widget.place?.label ?? '';
          _results = [];
          _error = null;
        });
      }
    });
  }

  @override
  void didUpdateWidget(covariant _PlaceField old) {
    super.didUpdateWidget(old);
    if (!_focus.hasFocus && widget.place?.label != old.place?.label) _ctl.text = widget.place?.label ?? '';
  }

  void _search(String q) {
    _debounce?.cancel();
    if (q.trim().length < 3) {
      setState(() {
        _results = [];
        _error = null;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 450), () async {
      setState(() => _busy = true);
      try {
        final r = await Api.instance.get('/api/geo/search', {'q': q.trim(), 'cc': widget.cc}) as Map;
        if (!mounted) return;
        setState(() {
          _results = [for (final p in ((r['results'] as List?) ?? []).cast<Map>()) Place(p['label'] as String, asDouble(p['lat']), asDouble(p['lng']))];
          _error = _results.isEmpty ? 'No places found. Try a nearby town or landmark.' : null;
        });
      } catch (e) {
        if (mounted) setState(() => _error = errorText(e));
      } finally {
        if (mounted) setState(() => _busy = false);
      }
    });
  }

  void _choose(Place p) {
    _ctl.text = p.label;
    setState(() => _results = []);
    widget.onChanged(p);
    _focus.unfocus();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _ctl.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      TextField(
        controller: _ctl,
        focusNode: _focus,
        minLines: 1,
        maxLines: 2,
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          labelText: widget.label,
          hintText: 'Area, street or landmark',
          prefixIcon: Icon(widget.icon, color: widget.color),
          suffixIcon: _busy
              ? const Padding(padding: EdgeInsets.all(14), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
              : _ctl.text.isNotEmpty
                  ? IconButton(
                      tooltip: 'Clear',
                      icon: const Icon(Icons.close),
                      onPressed: () {
                        _ctl.clear();
                        setState(() => _results = []);
                        widget.onChanged(null);
                        _focus.requestFocus();
                      },
                    )
                  : const Icon(Icons.search),
        ),
        onChanged: (q) {
          setState(() {});
          _search(q);
        },
        onSubmitted: (_) {
          if (_results.isNotEmpty) _choose(_results.first);
        },
      ),
      if (_focus.hasFocus && (_results.isNotEmpty || _error != null))
        Container(
          margin: const EdgeInsets.only(top: 4),
          decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(12), border: Border.all(color: c.border)),
          child: Column(children: [
            if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: c.muted))),
            for (final p in _results)
              ListTile(dense: true, leading: const Icon(Icons.place_outlined), title: Text(p.label, maxLines: 2, overflow: TextOverflow.ellipsis), onTap: () => _choose(p)),
          ]),
        ),
    ]);
  }
}

class _Posted extends StatelessWidget {
  const _Posted();
  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Center(
                child: Container(
                  width: 96,
                  height: 96,
                  decoration: BoxDecoration(color: RC.success.withValues(alpha: .12), shape: BoxShape.circle),
                  child: const Icon(Icons.check_rounded, color: RC.success, size: 56),
                ),
              ),
              const SizedBox(height: 24),
              Text('Load posted', textAlign: TextAlign.center, style: heading(context, size: 26, weight: FontWeight.w800)),
              const SizedBox(height: 8),
              Text(
                'Drivers with a matching vehicle can see it now. You get bids in My loads.',
                textAlign: TextAlign.center,
                style: TextStyle(color: context.rc.text, fontSize: 15),
              ),
              const SizedBox(height: 32),
              FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(t(context, 'myLoads'))),
            ]),
          ),
        ),
      );
}
