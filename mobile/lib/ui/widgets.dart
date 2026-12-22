import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/api.dart';
import '../core/config.dart';
import '../core/format.dart';
import '../core/l10n.dart';
import '../core/theme.dart';

/// One messenger for the whole app, so a toast survives a page change.
final messengerKey = GlobalKey<ScaffoldMessengerState>();

void toast(String message, {bool error = false}) {
  final m = messengerKey.currentState;
  if (m == null) return;
  m
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      backgroundColor: error ? RC.danger : RC.success,
      duration: Duration(milliseconds: error ? 4000 : 2600),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      content: Row(children: [
        Icon(error ? Icons.error_outline : Icons.check_circle, color: Colors.white),
        const SizedBox(width: 10),
        Expanded(child: Text(message, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600))),
      ]),
    ));
}

String errorText(Object e) => e is ApiException ? e.message : 'Something went wrong. Please try again.';

enum BtnKind { primary, outline, danger, amber }

/// The app's action button: a spinner for at least [Config.minActionMs], a ✓ for a moment, then a green toast
/// with [success]. Errors show a red toast. Returns false from [onPressed] to skip the success state.
class ActionButton extends StatefulWidget {
  const ActionButton({super.key, required this.label, required this.onPressed, this.success, this.icon, this.kind = BtnKind.primary, this.enabled = true});
  final String label;
  final String? success;
  final IconData? icon;
  final BtnKind kind;
  final bool enabled;
  final Future<Object?> Function() onPressed;

  @override
  State<ActionButton> createState() => _ActionButtonState();
}

class _ActionButtonState extends State<ActionButton> {
  bool _busy = false;
  bool _done = false;

  Future<void> _run() async {
    if (_busy) return;
    HapticFeedback.lightImpact();
    setState(() => _busy = true);
    final started = DateTime.now();
    try {
      final result = await widget.onPressed();
      final left = Config.minActionMs - DateTime.now().difference(started).inMilliseconds;
      if (left > 0) await Future<void>.delayed(Duration(milliseconds: left));
      if (result == false) return;
      if (widget.success != null) toast(widget.success!);
      if (mounted) setState(() => _done = true);
      Timer(const Duration(milliseconds: 900), () {
        if (mounted) setState(() => _done = false);
      });
    } catch (e) {
      toast(errorText(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    final fg = widget.kind == BtnKind.outline ? c.heading : (widget.kind == BtnKind.amber ? RC.navy : Colors.white);
    final child = AnimatedSwitcher(
      duration: const Duration(milliseconds: 180),
      child: _busy
          ? SizedBox(key: const ValueKey('busy'), width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: fg))
          : _done
              ? Icon(Icons.check_rounded, key: const ValueKey('done'), color: fg, size: 26)
              : Row(key: const ValueKey('idle'), mainAxisSize: MainAxisSize.min, children: [
                  if (widget.icon != null) ...[Icon(widget.icon, size: 20), const SizedBox(width: 8)],
                  Flexible(child: Text(widget.label, overflow: TextOverflow.ellipsis)),
                ]),
    );
    // While busy the button keeps its colour (a no-op press), so the spinner reads as "working", not "disabled".
    final VoidCallback? onPressed = _busy ? () {} : (widget.enabled ? _run : null);
    if (widget.kind == BtnKind.outline) return OutlinedButton(onPressed: onPressed, child: child);
    final bg = switch (widget.kind) { BtnKind.danger => RC.danger, BtnKind.amber => c.amber, _ => c.accent };
    return FilledButton(
      style: FilledButton.styleFrom(backgroundColor: bg, foregroundColor: fg, disabledBackgroundColor: bg.withValues(alpha: .35), disabledForegroundColor: fg.withValues(alpha: .8)),
      onPressed: onPressed,
      child: child,
    );
  }
}

/// Navy page header with a big title and a grey subtitle, as in the design.
class RihlaPage extends StatelessWidget {
  const RihlaPage({super.key, required this.title, this.subtitle, required this.body, this.actions, this.bottom, this.fab, this.back = true});
  final String title;
  final String? subtitle;
  final Widget body;
  final List<Widget>? actions;
  final Widget? bottom;
  final Widget? fab;
  final bool back;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: back,
        toolbarHeight: subtitle == null ? 64 : 76,
        titleSpacing: back && Navigator.canPop(context) ? 0 : 20,
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: heading(context, size: 22, color: Colors.white)),
          if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(subtitle!, style: const TextStyle(fontSize: 13, color: Color(0xFFB6C2D4)))),
        ]),
        actions: actions,
      ),
      body: body,
      bottomNavigationBar: bottom,
      floatingActionButton: fab,
    );
  }
}

class AppCard extends StatelessWidget {
  const AppCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.color});
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    return Container(
      decoration: BoxDecoration(
        color: color ?? c.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: c.border),
        boxShadow: context.isDark ? null : const [BoxShadow(color: Color(0x0D0B1F3A), blurRadius: 2, offset: Offset(0, 1)), BoxShadow(color: Color(0x0F0B1F3A), blurRadius: 18, offset: Offset(0, 6))],
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(borderRadius: BorderRadius.circular(16), onTap: onTap, child: Padding(padding: padding, child: child)),
      ),
    );
  }
}

class Chip2 extends StatelessWidget {
  const Chip2(this.label, this.color, {super.key, this.icon});
  final String label;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: context.isDark ? .22 : .12), borderRadius: BorderRadius.circular(24)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: 14, color: context.isDark ? Colors.white : color), const SizedBox(width: 4)],
        Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: context.isDark ? Colors.white : color)),
      ]),
    );
  }
}

class StatusChip extends StatelessWidget {
  const StatusChip(this.map, this.status, {super.key});
  final Map<String, StatusStyle> map;
  final String? status;
  @override
  Widget build(BuildContext context) {
    final s = styleOf(map, status);
    return Chip2(s.label, s.color);
  }
}

/// Every money screen says this.
class SimulatedPill extends StatelessWidget {
  const SimulatedPill({super.key});
  @override
  Widget build(BuildContext context) => Chip2(t(context, 'simulated'), RC.warning, icon: Icons.science_outlined);
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 20, 4, 10),
        child: Row(children: [Expanded(child: Text(text, style: heading(context, size: 16))), ?trailing]),
      );
}

class InfoRow extends StatelessWidget {
  const InfoRow(this.label, this.value, {super.key, this.bold = false});
  final String label, value;
  final bool bold;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Text(label, style: TextStyle(color: context.rc.muted))),
          const SizedBox(width: 12),
          Flexible(child: Text(RegExp(r'[\u0600-\u06FF]').hasMatch(value) ? value : ltr(value), textAlign: TextAlign.end, style: bold ? heading(context, size: 15) : TextStyle(color: context.rc.heading, fontWeight: FontWeight.w500))),
        ]),
      );
}

/// Pickup → drop with the two dots, used on load and trip cards.
class RouteLine extends StatelessWidget {
  const RouteLine(this.from, this.to, {super.key, this.dense = false});
  final String? from, to;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    Widget row(Color dot, String? text) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 5), child: Icon(Icons.circle, size: 10, color: dot)),
          const SizedBox(width: 10),
          Expanded(child: Text(text ?? '—', maxLines: dense ? 1 : 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: c.heading, fontWeight: FontWeight.w600))),
        ]);
    return Column(children: [
      row(c.accent, from),
      Padding(
        padding: const EdgeInsetsDirectional.only(start: 4, top: 2, bottom: 2),
        child: Align(alignment: AlignmentDirectional.centerStart, child: Container(width: 2, height: dense ? 10 : 14, color: c.border)),
      ),
      row(c.amber, to),
    ]);
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, this.text, this.action});
  final IconData icon;
  final String title;
  final String? text;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 48),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(color: context.rc.tint, shape: BoxShape.circle),
            child: Icon(icon, size: 34, color: context.rc.accent),
          ),
          const SizedBox(height: 16),
          Text(title, textAlign: TextAlign.center, style: heading(context, size: 17)),
          if (text != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(text!, textAlign: TextAlign.center, style: TextStyle(color: context.rc.text))),
          if (action != null) Padding(padding: const EdgeInsets.only(top: 18), child: action),
        ]),
      );
}

class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.message, required this.onRetry});
  final String message;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => EmptyState(
        icon: Icons.wifi_off_rounded,
        title: t(context, 'couldNotLoad'),
        text: message,
        action: SizedBox(width: 180, child: OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(t(context, 'tryAgain')))),
      );
}

/// Grey placeholder cards while a screen loads.
class LoadingList extends StatefulWidget {
  const LoadingList({super.key, this.count = 4});
  final int count;
  @override
  State<LoadingList> createState() => _LoadingListState();
}

class _LoadingListState extends State<LoadingList> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat(reverse: true);
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: Tween(begin: .45, end: 1.0).animate(_c),
      child: ListView(
        padding: const EdgeInsets.all(16),
        physics: const NeverScrollableScrollPhysics(),
        children: [
          for (var i = 0; i < widget.count; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Container(height: i == 0 ? 120 : 92, decoration: BoxDecoration(color: context.rc.border.withValues(alpha: .6), borderRadius: BorderRadius.circular(16))),
            ),
        ],
      ),
    );
  }
}

/// Loads data, shows the skeleton / error / content, and refreshes on pull-down.
class AsyncView<T> extends StatefulWidget {
  const AsyncView({super.key, required this.load, required this.builder, this.skeleton = 4});
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;
  final int skeleton;
  @override
  State<AsyncView<T>> createState() => AsyncViewState<T>();
}

class AsyncViewState<T> extends State<AsyncView<T>> {
  T? _data;
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    reload();
  }

  Future<void> reload() async {
    try {
      final d = await widget.load();
      if (mounted) {
        setState(() {
          _data = d;
          _error = null;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e;
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _data == null) return LoadingList(count: widget.skeleton);
    if (_data == null) {
      return ErrorState(message: errorText(_error ?? ''), onRetry: () {
        setState(() => _loading = true);
        reload();
      });
    }
    return RefreshIndicator(onRefresh: reload, child: widget.builder(context, _data as T, reload));
  }
}

/// Six (or four) boxes for a code. Backed by one hidden text field so paste and autofill work.
class OtpField extends StatefulWidget {
  const OtpField({super.key, required this.length, required this.onChanged, this.onCompleted, this.autofocus = true});
  final int length;
  final ValueChanged<String> onChanged;
  final ValueChanged<String>? onCompleted;
  final bool autofocus;
  @override
  State<OtpField> createState() => _OtpFieldState();
}

class _OtpFieldState extends State<OtpField> {
  final _ctl = TextEditingController();
  final _focus = FocusNode();

  @override
  void dispose() {
    _ctl.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    return GestureDetector(
      onTap: () => _focus.requestFocus(),
      child: Stack(children: [
        Opacity(
          opacity: 0,
          child: SizedBox(
            height: 56,
            child: TextField(
              controller: _ctl,
              focusNode: _focus,
              autofocus: widget.autofocus,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(widget.length)],
              onChanged: (v) {
                setState(() {});
                widget.onChanged(v);
                if (v.length == widget.length) widget.onCompleted?.call(v);
              },
            ),
          ),
        ),
        ListenableBuilder(
          listenable: _focus,
          builder: (context, _) => Directionality(
            textDirection: TextDirection.ltr,
            child: Row(children: [
              for (var i = 0; i < widget.length; i++) ...[
                if (i > 0) const SizedBox(width: 8),
                Expanded(
                  child: Container(
                    height: 56,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: c.card,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: _focus.hasFocus && i == _ctl.text.length.clamp(0, widget.length - 1) ? c.accent : c.border, width: _focus.hasFocus && i == _ctl.text.length ? 2 : 1),
                    ),
                    child: Text(i < _ctl.text.length ? _ctl.text[i] : '', style: heading(context, size: 22)),
                  ),
                ),
              ],
            ]),
          ),
        ),
      ]),
    );
  }
}

class Banner2 extends StatelessWidget {
  const Banner2({super.key, required this.text, this.color = RC.info, this.icon = Icons.info_outline});
  final String text;
  final Color color;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: color.withValues(alpha: context.isDark ? .2 : .08), borderRadius: BorderRadius.circular(12), border: Border.all(color: color.withValues(alpha: .3))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: TextStyle(color: context.isDark ? Colors.white : context.rc.heading))),
        ]),
      );
}

/// Big number on a card, e.g. earnings.
class StatTile extends StatelessWidget {
  const StatTile({super.key, required this.label, required this.value, this.icon});
  final String label, value;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (icon != null) Icon(icon, color: context.rc.accent),
          const SizedBox(height: 6),
          Text(value, style: heading(context, size: 20)),
          Text(label, style: TextStyle(color: context.rc.muted, fontSize: 12)),
        ]),
      );
}

Future<T?> sheet<T>(BuildContext context, Widget child) => showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.rc.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
        child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), child: child),
      ),
    );

class SheetHandle extends StatelessWidget {
  const SheetHandle({super.key});
  @override
  Widget build(BuildContext context) => Center(
        child: Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16), decoration: BoxDecoration(color: context.rc.border, borderRadius: BorderRadius.circular(4))),
      );
}

/// Ask for a reason (dispute, cancel). Returns null when dismissed.
Future<String?> askReason(BuildContext context, {required String title, required String hint, int min = 5}) {
  final ctl = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) => AlertDialog(
        title: Text(title),
        content: TextField(controller: ctl, autofocus: true, maxLines: 3, maxLength: 300, decoration: InputDecoration(hintText: hint), onChanged: (_) => setS(() {})),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(t(ctx, 'cancel'))),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(96, 44)),
            onPressed: ctl.text.trim().length >= min ? () => Navigator.pop(ctx, ctl.text.trim()) : null,
            child: Text(t(ctx, 'send')),
          ),
        ],
      ),
    ),
  );
}

Future<bool> confirm(BuildContext context, {required String title, required String text, String? yes}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(text),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(t(ctx, 'cancel'))),
        FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(96, 44)), onPressed: () => Navigator.pop(ctx, true), child: Text(yes ?? t(ctx, 'confirm'))),
      ],
    ),
  );
  return r ?? false;
}
