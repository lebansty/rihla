import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/vehicle_picker.dart';
import '../../ui/widgets.dart';
import 'auth_widgets.dart';

/// Driver sign-up: details → vehicle → documents → code. The code goes to the email when one is given.
class DriverSignupScreen extends StatefulWidget {
  const DriverSignupScreen({super.key});
  @override
  State<DriverSignupScreen> createState() => _DriverSignupScreenState();
}

class _DriverSignupScreenState extends State<DriverSignupScreen> {
  int _step = 0;
  final _name = TextEditingController();
  final _company = TextEditingController();
  final _email = TextEditingController();
  final _licence = TextEditingController();
  final _plate = TextEditingController();
  String _phone = '';
  String? _vehicle;
  String? _rc, _licenceDoc;
  String? _sentTo;

  static const _titles = ['About you', 'Your vehicle', 'Documents', 'Verify'];

  bool get _emailOk => _email.text.trim().isEmpty || emailRe.hasMatch(_email.text.trim());
  bool get _canNext => switch (_step) {
        0 => _name.text.trim().length >= 2 && _phone.isNotEmpty && _licence.text.trim().length >= 4 && _emailOk,
        1 => _vehicle != null && _plate.text.trim().length >= 4,
        2 => _rc != null && _licenceDoc != null,
        _ => false,
      };

  Future<Object?> _sendCode() async {
    _sentTo = await requestOtp(_phone, 'REGISTER', email: _email.text.trim());
    setState(() => _step = 3);
    return true;
  }

  Future<Object?> _register(String code) async {
    final res = await Api.instance.multipart('/api/register/driver', {
      'name': _name.text.trim(),
      if (_company.text.trim().isNotEmpty) 'companyName': _company.text.trim(),
      'vehicleType': _vehicle!,
      'vehicleNumber': _plate.text.trim().toUpperCase(),
      'licenceNumber': _licence.text.trim().toUpperCase(),
      'phone': _phone,
      if (_email.text.trim().isNotEmpty) 'email': _email.text.trim(),
      'otp': code,
    }, {
      'rcDoc': _rc!,
      'licenceDoc': _licenceDoc!,
    });
    if (mounted) await startSession(context, res);
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final body = switch (_step) {
      0 => [
          TextField(controller: _name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Full name'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          PhoneField(onChanged: (v) => setState(() => _phone = v)),
          const SizedBox(height: 12),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: InputDecoration(labelText: '${t(context, 'email')} (${t(context, 'optional')})', helperText: t(context, 'emailHelp'), errorText: _emailOk ? null : 'Enter a valid email'),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 12),
          TextField(controller: _licence, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Driving licence number'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          TextField(controller: _company, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: 'Transport company (${t(context, 'optional')})', helperText: 'Leave empty if you drive on your own')),
        ],
      1 => [
          VehicleField(value: _vehicle, onChanged: (v) => setState(() => _vehicle = v)),
          const SizedBox(height: 12),
          TextField(controller: _plate, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Vehicle number', hintText: 'MH12AB1234'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 16),
          const Banner2(text: 'You will only see loads this vehicle can carry. You can ask to change it later with a new RC.'),
        ],
      2 => [
          DocPicker(label: 'Vehicle registration (RC)', path: _rc, onPicked: (p) => setState(() => _rc = p)),
          const SizedBox(height: 12),
          DocPicker(label: 'Driving licence', path: _licenceDoc, onPicked: (p) => setState(() => _licenceDoc = p)),
          const SizedBox(height: 16),
          const Banner2(text: 'Rihla checks these before you can take loads.', icon: Icons.verified_user_outlined),
        ],
      _ => [
          OtpStep(
            sentTo: _sentTo,
            verifyLabel: 'Create my account',
            successMessage: 'Account created · we are checking your documents',
            onResend: () async => _sentTo = await requestOtp(_phone, 'REGISTER', email: _email.text.trim()),
            onVerify: _register,
          ),
        ],
    };
    return PopScope(
      canPop: _step == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _step--);
      },
      child: RihlaPage(
        title: t(context, 'signup'),
        subtitle: 'Driver · ${_titles[_step]}',
        body: ListView(padding: const EdgeInsets.all(20), children: [
          StepBar(step: _step, total: 4),
          const SizedBox(height: 20),
          ...body,
          if (_step < 3) ...[
            const SizedBox(height: 24),
            _step == 2
                ? ActionButton(label: t(context, 'sendCode'), enabled: _canNext, onPressed: _sendCode, success: 'Code sent')
                : FilledButton(onPressed: _canNext ? () => setState(() => _step++) : null, child: Text(t(context, 'next'))),
          ],
          if (_step > 0) TextButton(onPressed: () => setState(() => _step--), child: Text(t(context, 'back'), style: TextStyle(color: context.rc.muted))),
        ]),
      ),
    );
  }
}
