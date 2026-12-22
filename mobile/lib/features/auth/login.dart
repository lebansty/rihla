import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import 'auth_widgets.dart';
import 'welcome.dart';

/// Phone number → 6-digit code (by email when the account has one) → home.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  String _phone = '';
  bool _codeSent = false;
  String? _sentTo;

  Future<Object?> _send() async {
    _sentTo = await requestOtp(_phone, 'LOGIN');
    setState(() => _codeSent = true);
    return true;
  }

  @override
  Widget build(BuildContext context) {
    return RihlaPage(
      title: t(context, 'loginTitle'),
      subtitle: _codeSent ? _phone : t(context, 'loginText'),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 250),
          child: !_codeSent
              ? Column(key: const ValueKey('phone'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  PhoneField(onChanged: (v) => setState(() => _phone = v)),
                  const SizedBox(height: 20),
                  ActionButton(label: t(context, 'sendCode'), icon: Icons.sms_outlined, enabled: _phone.isNotEmpty, onPressed: _send, success: 'Code sent'),
                  const SizedBox(height: 16),
                  TextButton(
                    onPressed: () => Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => const WelcomeScreen())),
                    child: Text(t(context, 'newHere')),
                  ),
                ])
              : Column(key: const ValueKey('otp'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  OtpStep(
                    sentTo: _sentTo,
                    successMessage: 'Logged in',
                    onResend: () async => _sentTo = await requestOtp(_phone, 'LOGIN'),
                    onVerify: (code) async {
                      final res = await Api.instance.post('/api/auth/login', {'phone': _phone, 'otp': code});
                      if (context.mounted) await startSession(context, res);
                      return true;
                    },
                  ),
                  TextButton(onPressed: () => setState(() => _codeSent = false), child: Text(t(context, 'changeNumber'), style: TextStyle(color: context.rc.muted))),
                ]),
        ),
      ]),
    );
  }
}
