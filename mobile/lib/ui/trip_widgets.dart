import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/theme.dart';
import 'widgets.dart';

/// Numbered card for the current step of a trip.
class StepCard extends StatelessWidget {
  const StepCard({super.key, required this.n, required this.title, this.sub, required this.children});
  final int n;
  final String title;
  final String? sub;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CircleAvatar(radius: 16, backgroundColor: context.rc.accent, child: Text('$n', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800))),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: heading(context, size: 18)),
                if (sub != null) Text(sub!, style: TextStyle(color: context.rc.text)),
              ]),
            ),
          ]),
          const SizedBox(height: 16),
          ...children,
        ]),
      );
}

const _steps = ['ACCEPTED', 'AT_PICKUP', 'IN_TRANSIT', 'AT_DROP', 'DELIVERED', 'CLOSED'];
const _stepLabels = ['Assigned', 'Pickup', 'On road', 'Drop', 'Delivered', 'Paid'];

/// Six dots from "Assigned" to "Paid".
class TripProgress extends StatelessWidget {
  const TripProgress({super.key, required this.status});
  final String status;
  @override
  Widget build(BuildContext context) {
    final c = context.rc;
    var at = _steps.indexOf(status == 'POD_VERIFIED' ? 'DELIVERED' : status);
    if (status == 'POSTED' || status == 'AWAITING_PAYMENT') at = -1;
    if (status == 'DISPUTED') at = 4;
    return Row(children: [
      for (var i = 0; i < _steps.length; i++)
        Expanded(
          child: Column(children: [
            Row(children: [
              Expanded(child: Container(height: 3, color: i == 0 ? Colors.transparent : (i <= at ? c.accent : c.border))),
              Container(
                width: 18,
                height: 18,
                decoration: BoxDecoration(shape: BoxShape.circle, color: i <= at ? c.accent : c.card, border: Border.all(color: i <= at ? c.accent : c.border, width: 2)),
                child: i < at || (i == at && status == 'CLOSED') ? const Icon(Icons.check, size: 12, color: Colors.white) : null,
              ),
              Expanded(child: Container(height: 3, color: i == _steps.length - 1 ? Colors.transparent : (i < at ? c.accent : c.border))),
            ]),
            const SizedBox(height: 4),
            Text(_stepLabels[i], style: TextStyle(fontSize: 10, fontWeight: i == at ? FontWeight.w800 : FontWeight.w500, color: i <= at ? c.heading : c.muted)),
          ]),
        ),
    ]);
  }
}

/// Trip events, newest first.
class TripTimeline extends StatelessWidget {
  const TripTimeline({super.key, required this.events});
  final List events;
  @override
  Widget build(BuildContext context) {
    final list = events.cast<Map>().toList()..sort((a, b) => '${b['createdAt']}'.compareTo('${a['createdAt']}'));
    if (list.isEmpty) return AppCard(child: Text('No updates yet.', style: TextStyle(color: context.rc.muted)));
    return AppCard(
      child: Column(children: [
        for (var i = 0; i < list.length; i++)
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Column(children: [
                Container(width: 10, height: 10, margin: const EdgeInsets.only(top: 5), decoration: BoxDecoration(shape: BoxShape.circle, color: i == 0 ? context.rc.accent : context.rc.border)),
                if (i < list.length - 1) Expanded(child: Container(width: 2, color: context.rc.border)),
              ]),
              const SizedBox(width: 12),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(list[i]['note'] as String? ?? styleOf(tripStatus, list[i]['toStatus'] as String?).label, style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading)),
                    Text(dateTime(list[i]['createdAt']), style: TextStyle(fontSize: 12, color: context.rc.muted)),
                  ]),
                ),
              ),
            ]),
          ),
      ]),
    );
  }
}

/// Thumbnails of trip photos (loaded with the session headers). Tap to see one full screen.
class PhotoRow extends StatelessWidget {
  const PhotoRow({super.key, required this.label, required this.docs});
  final String label;
  final List docs;
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(label, style: TextStyle(fontWeight: FontWeight.w600, color: context.rc.heading))),
          Chip2('${docs.length}', docs.isEmpty ? context.rc.muted : RC.success, icon: Icons.photo_outlined),
        ]),
        if (docs.isNotEmpty) ...[
          const SizedBox(height: 8),
          SizedBox(
            height: 72,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: docs.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (context, i) => DocThumb(doc: docs[i] as Map, size: 72),
            ),
          ),
        ],
      ]);
}

class DocThumb extends StatelessWidget {
  const DocThumb({super.key, required this.doc, this.size = 64});
  final Map doc;
  final double size;
  @override
  Widget build(BuildContext context) {
    final url = Api.instance.uri(doc['url'] as String).toString();
    final isImage = (doc['mimeType'] as String? ?? 'image/').startsWith('image/');
    return GestureDetector(
      onTap: isImage
          ? () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => Scaffold(
                    backgroundColor: Colors.black,
                    appBar: AppBar(backgroundColor: Colors.black, title: Text(doc['name'] as String? ?? '')),
                    body: InteractiveViewer(child: Center(child: Image.network(url, headers: Api.instance.headers))),
                  ),
                ),
              )
          : null,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Container(
          width: size,
          height: size,
          color: context.rc.tint,
          child: isImage
              ? Image.network(url, headers: Api.instance.headers, fit: BoxFit.cover, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined))
              : const Icon(Icons.picture_as_pdf_outlined),
        ),
      ),
    );
  }
}
