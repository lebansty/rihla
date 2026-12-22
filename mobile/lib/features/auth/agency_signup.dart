import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import 'auth_widgets.dart';

/// Agency sign-up: company → contact → documents → code.
class AgencySignupScreen extends StatefulWidget {
  const AgencySignupScreen({super.key});
  @override
  State<AgencySignupScreen> createState() => _AgencySignupScreenState();
}

class _AgencySignupScreenState extends State<AgencySignupScreen> {
  int _step = 0;
  final _company = TextEditingController();
  final _vat = TextEditingController();
  final _reg = TextEditingController();
  final _contact = TextEditingController();
  final _email = TextEditingController();
  String _phone = '';
  String _companyPhone = '';
  String? _vatCert, _regCert;
  String? _sentTo;

  static const _titles = ['Company', 'Contact', 'Documents', 'Verify'];

  bool get _emailOk => _email.text.trim().isEmpty || emailRe.hasMatch(_email.text.trim());
  bool get _canNext => switch (_step) {
        0 => _company.text.trim().length >= 2 && _vat.text.trim().length >= 3 && _reg.text.trim().length >= 3 && _companyPhone.isNotEmpty,
        1 => _phone.isNotEmpty && _emailOk,
        2 => _vatCert != null && _regCert != null,
        _ => false,
      };

  Future<Object?> _sendCode() async {
    _sentTo = await requestOtp(_phone, 'REGISTER', email: _email.text.trim());
    setState(() => _step = 3);
    return true;
  }

  Future<Object?> _register(String code) async {
    final res = await Api.instance.multipart('/api/register/agency', {
      'companyName': _company.text.trim(),
      'vatNumber': _vat.text.trim(),
      'companyRegNumber': _reg.text.trim(),
      'phone': _phone,
      'companyPhone': _companyPhone,
      if (_contact.text.trim().isNotEmpty) 'contactName': _contact.text.trim(),
      if (_email.text.trim().isNotEmpty) 'email': _email.text.trim(),
      'otp': code,
    }, {
      'vatCert': _vatCert!,
      'regCert': _regCert!,
    });
    if (mounted) await startSession(context, res);
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final body = switch (_step) {
      0 => [
          TextField(controller: _company, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Company name'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          TextField(controller: _vat, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'VAT / GST number'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          TextField(controller: _reg, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Company registration number'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          PhoneField(label: 'Company phone', onChanged: (v) => setState(() => _companyPhone = v)),
        ],
      1 => [
          TextField(controller: _contact, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: 'Your name (${t(context, 'optional')})'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          PhoneField(label: 'Your mobile (for login)', onChanged: (v) => setState(() => _phone = v)),
          const SizedBox(height: 12),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: InputDecoration(labelText: '${t(context, 'email')} (${t(context, 'optional')})', helperText: t(context, 'emailHelp'), errorText: _emailOk ? null : 'Enter a valid email'),
            onChanged: (_) => setState(() {}),
          ),
        ],
      2 => [
          DocPicker(label: 'VAT / GST certificate', path: _vatCert, onPicked: (p) => setState(() => _vatCert = p)),
          const SizedBox(height: 12),
          DocPicker(label: 'Company registration certificate', path: _regCert, onPicked: (p) => setState(() => _regCert = p)),
          const SizedBox(height: 16),
          const Banner2(text: 'Rihla checks these before you can post loads.', icon: Icons.verified_user_outlined),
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
        subtitle: 'Agency · ${_titles[_step]}',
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
