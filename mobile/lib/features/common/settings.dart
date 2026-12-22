import 'package:flutter/material.dart';

import '../../core/config.dart';
import '../../core/l10n.dart';
import '../../core/session.dart';
import '../../ui/widgets.dart';

/// Language, appearance and log out: the bottom of both profile screens.
class SettingsCard extends StatelessWidget {
  const SettingsCard({super.key});

  @override
  Widget build(BuildContext context) {
    final s = Session.instance;
    return AppCard(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(children: [
        ListTile(
          leading: const Icon(Icons.translate),
          title: Text(t(context, 'language')),
          trailing: SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: 'en', label: Text('EN')), ButtonSegment(value: 'ar', label: Text('عربي'))],
            selected: {s.locale.languageCode},
            onSelectionChanged: (v) => s.setLocale(v.first),
          ),
        ),
        ListTile(
          leading: const Icon(Icons.dark_mode_outlined),
          title: Text(t(context, 'theme')),
          trailing: DropdownButton<ThemeMode>(
            value: s.themeMode,
            underline: const SizedBox(),
            items: [
              DropdownMenuItem(value: ThemeMode.system, child: Text(t(context, 'themeSystem'))),
              DropdownMenuItem(value: ThemeMode.light, child: Text(t(context, 'themeLight'))),
              DropdownMenuItem(value: ThemeMode.dark, child: Text(t(context, 'themeDark'))),
            ],
            onChanged: (m) => s.setThemeMode(m!),
          ),
        ),
        const Divider(),
        ListTile(
          leading: const Icon(Icons.logout, color: Colors.red),
          title: Text(t(context, 'logout'), style: const TextStyle(color: Colors.red, fontWeight: FontWeight.w600)),
          onTap: () async {
            if (await confirm(context, title: t(context, 'logout'), text: 'You will need a new code to log in again.', yes: t(context, 'logout'))) {
              await s.signOut();
              toast('Logged out');
            }
          },
        ),
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text('Rihla 0.1.0 · ${Config.apiBase.replaceFirst(RegExp('^https?://'), '')}', style: const TextStyle(fontSize: 11, color: Colors.grey)),
        ),
      ]),
    );
  }
}
