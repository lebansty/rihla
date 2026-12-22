import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:rihla/core/format.dart';
import 'package:rihla/core/theme.dart';
import 'package:rihla/ui/widgets.dart';

Widget _app(Widget child, {Brightness brightness = Brightness.light}) => MaterialApp(
      scaffoldMessengerKey: messengerKey,
      theme: buildTheme(brightness),
      home: Scaffold(body: Padding(padding: const EdgeInsets.all(16), child: child)),
    );

void main() {
  setUpAll(() => GoogleFonts.config.allowRuntimeFetching = false);

  group('money', () {
    test('formats minor units like the website', () {
      expect(money(4500000, 'INR'), contains('₹45,000'));
      expect(money(125050, 'AED'), contains('1,251'));
      expect(money(125050, 'AED', decimals: true), contains('1,250.50'));
      expect(money(null, 'SAR'), contains('0'));
    });
    test('major() turns minor units into an input value', () {
      expect(major(4500000), '45000');
      expect(major(12345), '123.45');
    });
  });

  test('cargoText shows the optional size and pieces', () {
    expect(cargoText({}), isNull);
    expect(cargoText({'lengthM': 4, 'widthM': 2.25, 'heightM': 1.8, 'pieces': 24}), '4 × 2.25 × 1.8 m (L × W × H) · 24 pieces');
    expect(cargoText({'pieces': 1}), '1 piece');
  });

  test('joinPhone builds E.164 and drops a leading 0', () {
    expect(joinPhone('+91', '98765 43210'), '+919876543210');
    expect(joinPhone('+971', '050 123 4567'), '+971501234567');
  });

  test('vehicle catalogue matches the server (37 types)', () {
    expect(vehicleTypes.length, 37);
    expect(vehicleOf('FT40_FLATBED')!.capacity, 30);
    expect(vehicleLabel('T3_REEFER'), ltr('3 ton · Reefer (refrigerated)')); // isolated so it reads left-to-right in Arabic
    expect(ltr(ltr('x')), ltr('x')); // never wrapped twice
  });

  testWidgets('OtpField only takes digits and reports completion', (tester) async {
    String? done;
    var value = '';
    await tester.pumpWidget(_app(OtpField(length: 6, onChanged: (v) => value = v, onCompleted: (v) => done = v)));
    await tester.enterText(find.byType(TextField), '12a3456789');
    await tester.pump();
    expect(value, '123456');
    expect(done, '123456');
    expect(find.text('6'), findsOneWidget);
  });

  testWidgets('ActionButton keeps its spinner for at least 600 ms, then shows the success toast', (tester) async {
    var calls = 0;
    await tester.pumpWidget(_app(ActionButton(label: 'Accept', success: 'Load accepted', onPressed: () async {
      calls++;
      return true;
    })));
    await tester.tap(find.text('Accept'));
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byType(CircularProgressIndicator), findsOneWidget, reason: 'still spinning before 600 ms');
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(find.text('Load accepted'), findsOneWidget);
    expect(calls, 1);
    await tester.pumpAndSettle(const Duration(seconds: 4));
  });

  testWidgets('ActionButton shows a red toast with the server sentence on error', (tester) async {
    await tester.pumpWidget(_app(ActionButton(label: 'Bid', onPressed: () async => throw Exception('x'))));
    await tester.tap(find.text('Bid'));
    await tester.pump(const Duration(milliseconds: 700));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Something went wrong. Please try again.'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 5));
  });

  testWidgets('theme carries the Rihla colours in light and dark', (tester) async {
    late RihlaColors light, dark;
    await tester.pumpWidget(_app(Builder(builder: (c) {
      light = c.rc;
      return const SizedBox();
    })));
    await tester.pumpWidget(_app(Builder(builder: (c) {
      dark = c.rc;
      return const SizedBox();
    }), brightness: Brightness.dark));
    await tester.pumpAndSettle();
    expect(light.accent, RC.teal);
    expect(light.heading, RC.navy);
    expect(dark.bg, RC.darkBg);
    expect(dark.accent, RC.darkTeal);
  });

  testWidgets('status chips use the website labels', (tester) async {
    await tester.pumpWidget(_app(const Column(children: [StatusChip(tripStatus, 'ACCEPTED'), StatusChip(payoutStatus, 'PAID')])));
    expect(find.text('Driver assigned'), findsOneWidget);
    expect(find.text('Paid by Rihla'), findsOneWidget);
  });
}
