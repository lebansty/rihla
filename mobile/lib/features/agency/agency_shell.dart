import 'package:flutter/material.dart';

import '../../core/l10n.dart';
import 'agency_home.dart';
import 'agency_profile.dart';
import 'my_loads.dart';
import 'pay_later.dart';
import 'post_load.dart';

/// Agency tabs: Home / My loads / Pay Later / Profile, with "Post a load" always one tap away.
class AgencyShell extends StatefulWidget {
  const AgencyShell({super.key});
  @override
  State<AgencyShell> createState() => _AgencyShellState();
}

class _AgencyShellState extends State<AgencyShell> {
  int _tab = 0;
  final _keys = List.generate(4, (_) => UniqueKey());

  void _go(int tab) => setState(() {
        _tab = tab;
        _keys[tab] = UniqueKey();
      });

  Future<void> _post() async {
    final posted = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const PostLoadScreen()));
    if (posted == true) _go(1);
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      AgencyHome(key: _keys[0], onPost: _post, onOpenTab: _go),
      MyLoadsScreen(key: _keys[1]),
      PayLaterScreen(key: _keys[2]),
      AgencyProfileScreen(key: _keys[3]),
    ];
    return Scaffold(
      body: IndexedStack(index: _tab, children: pages),
      floatingActionButton: _tab < 2 ? FloatingActionButton.extended(onPressed: _post, icon: const Icon(Icons.add), label: Text(t(context, 'postLoad'))) : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: _go,
        destinations: [
          NavigationDestination(icon: const Icon(Icons.dashboard_outlined), selectedIcon: const Icon(Icons.dashboard), label: t(context, 'home')),
          NavigationDestination(icon: const Icon(Icons.inventory_2_outlined), selectedIcon: const Icon(Icons.inventory_2), label: t(context, 'myLoads')),
          NavigationDestination(icon: const Icon(Icons.credit_card_outlined), selectedIcon: const Icon(Icons.credit_card), label: t(context, 'payLater')),
          NavigationDestination(icon: const Icon(Icons.apartment_outlined), selectedIcon: const Icon(Icons.apartment), label: t(context, 'profile')),
        ],
      ),
    );
  }
}
