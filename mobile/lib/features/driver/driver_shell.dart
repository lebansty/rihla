import 'package:flutter/material.dart';

import '../../core/l10n.dart';
import 'driver_home.dart';
import 'driver_profile.dart';
import 'earnings.dart';
import 'load_board.dart';

/// Driver tabs: Home / Loads / Earnings / Profile.
class DriverShell extends StatefulWidget {
  const DriverShell({super.key});
  @override
  State<DriverShell> createState() => DriverShellState();
}

class DriverShellState extends State<DriverShell> {
  int _tab = 0;
  // A new key rebuilds (and reloads) a tab when the user comes back to it.
  final _keys = List.generate(4, (_) => UniqueKey());

  void go(int tab) => setState(() {
        _tab = tab;
        _keys[tab] = UniqueKey();
      });

  @override
  Widget build(BuildContext context) {
    final pages = [
      DriverHome(key: _keys[0], onOpenLoads: () => go(1)),
      LoadBoard(key: _keys[1]),
      EarningsScreen(key: _keys[2]),
      DriverProfileScreen(key: _keys[3]),
    ];
    return Scaffold(
      body: IndexedStack(index: _tab, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: go,
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home_rounded), label: t(context, 'home')),
          NavigationDestination(icon: const Icon(Icons.inventory_2_outlined), selectedIcon: const Icon(Icons.inventory_2), label: t(context, 'loads')),
          NavigationDestination(icon: const Icon(Icons.account_balance_wallet_outlined), selectedIcon: const Icon(Icons.account_balance_wallet), label: t(context, 'earnings')),
          NavigationDestination(icon: const Icon(Icons.person_outline), selectedIcon: const Icon(Icons.person), label: t(context, 'profile')),
        ],
      ),
    );
  }
}
