import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/l10n.dart';
import '../core/theme.dart';
import 'widgets.dart';

/// A clearing agent as the API sends it: `{id?, name?, phone}`.
typedef Agent = Map<String, Object?>;

/// Name + phone (landlines allowed) with an Add button. Calls [onAdd] with `{name?, phone}`; clears itself when it returns true.
class AddAgentForm extends StatefulWidget {
  const AddAgentForm({super.key, required this.onAdd, this.initialDial = '+91'});
  final Future<bool> Function(Agent agent) onAdd;
  final String initialDial;
  @override
  State<AddAgentForm> createState() => _AddAgentFormState();
}

class _AddAgentFormState extends State<AddAgentForm> {
  late Dial _dial = dials.firstWhere((d) => d.code == widget.initialDial, orElse: () => dials.first);
  final _name = TextEditingController();
  final _phone = TextEditingController();

  String get _digits => _phone.text.replaceAll(RegExp(r'\D'), '').replaceFirst(RegExp('^0+'), '');
  // Same rule as the server's anyPhoneSchema: + and 8–15 digits in all.
  bool get _ok {
    final all = '${_dial.code.substring(1)}$_digits';
    return all.length >= 8 && all.length <= 15;
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      TextField(controller: _name, maxLength: 80, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: 'Agent name (${t(context, 'optional')})', counterText: '')),
      const SizedBox(height: 10),
      Directionality(
        textDirection: TextDirection.ltr,
        child: Row(children: [
          Container(
            height: 54,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(color: Theme.of(context).inputDecorationTheme.fillColor, borderRadius: BorderRadius.circular(12), border: Border.all(color: context.rc.border)),
            child: DropdownButtonHideUnderline(
              child: DropdownButton<Dial>(
                value: _dial,
                items: [for (final d in dials) DropdownMenuItem(value: d, child: Text('${d.flag} ${d.code}'))],
                onChanged: (d) => setState(() => _dial = d!),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(13)],
              decoration: const InputDecoration(labelText: 'Agent phone', hintText: 'Mobile or office number'),
              onChanged: (_) => setState(() {}),
            ),
          ),
        ]),
      ),
      const SizedBox(height: 10),
      ActionButton(
        label: t(context, 'addClearingAgent'),
        kind: BtnKind.outline,
        icon: Icons.person_add_alt_1_outlined,
        enabled: _ok,
        onPressed: () async {
          final added = await widget.onAdd({if (_name.text.trim().isNotEmpty) 'name': _name.text.trim(), 'phone': '${_dial.code}$_digits'});
          if (added && mounted) {
            _name.clear();
            _phone.clear();
            setState(() {});
          }
          return added ? null : false;
        },
      ),
    ]);
  }
}

class AgentTile extends StatelessWidget {
  const AgentTile({super.key, required this.agent, this.onRemove, this.call = false});
  final Agent agent;
  final Future<Object?> Function()? onRemove;
  final bool call;
  @override
  Widget build(BuildContext context) {
    final phone = agent['phone'] as String? ?? '';
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: CircleAvatar(backgroundColor: context.rc.tint, child: Icon(Icons.badge_outlined, color: context.rc.accent)),
      title: Text((agent['name'] as String?)?.isNotEmpty == true ? agent['name'] as String : 'Clearing agent', style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading)),
      subtitle: Text(ltr(phone)),
      onTap: call ? () => launchUrl(Uri.parse('tel:$phone')) : null,
      trailing: call
          ? Icon(Icons.call, color: context.rc.accent)
          : onRemove == null
              ? null
              : IconButton(
                  tooltip: 'Remove',
                  icon: const Icon(Icons.delete_outline, color: RC.danger),
                  onPressed: () async {
                    try {
                      await onRemove!();
                    } catch (e) {
                      toast(errorText(e), error: true);
                    }
                  },
                ),
    );
  }
}

/// Profile: the agency's clearing agents, add and remove on the server.
class ClearingAgentsCard extends StatelessWidget {
  const ClearingAgentsCard({super.key, required this.agents, required this.onChanged, this.initialDial = '+91'});
  final List agents;
  final Future<void> Function() onChanged;
  final String initialDial;
  @override
  Widget build(BuildContext context) => AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (agents.isEmpty) Text('No clearing agents yet. Drivers on your trips see these numbers for customs paperwork.', style: TextStyle(color: context.rc.muted)),
          for (final a in agents.cast<Map>())
            AgentTile(
              agent: a.cast<String, Object?>(),
              onRemove: () async {
                await Api.instance.delete('/api/agency/clearing-agents/${a['id']}');
                toast('Clearing agent removed');
                await onChanged();
                return null;
              },
            ),
          if (agents.length < 10) ...[
            const SizedBox(height: 8),
            AddAgentForm(
              initialDial: initialDial,
              onAdd: (agent) async {
                await Api.instance.post('/api/agency/clearing-agents', agent);
                toast('Clearing agent added');
                await onChanged();
                return true;
              },
            ),
          ],
        ]),
      );
}
