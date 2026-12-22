import 'package:flutter/material.dart';

import '../../core/theme.dart';

class RihlaLogo extends StatelessWidget {
  const RihlaLogo({super.key, this.size = 72, this.light = true});
  final double size;
  final bool light;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(
          width: size,
          height: size,
          decoration: BoxDecoration(color: RC.teal, borderRadius: BorderRadius.circular(size * .28)),
          child: Icon(Icons.local_shipping_rounded, color: Colors.white, size: size * .55),
        ),
        SizedBox(width: size * .22),
        Text('Rihla', style: heading(context, size: size * .5, weight: FontWeight.w800, color: light ? Colors.white : context.rc.heading)),
      ]);
}

class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});
  @override
  Widget build(BuildContext context) => const Scaffold(
        backgroundColor: RC.navy,
        body: Center(child: RihlaLogo()),
      );
}
