import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/l10n.dart';
import '../core/theme.dart';
import 'widgets.dart';

const _star = Color(0xFFF5A524);

/// "★ 4.6 (12)", or "No ratings yet". [rating] is `{average, count}` from the API.
class RatingBadge extends StatelessWidget {
  const RatingBadge({super.key, required this.rating, this.size = 12});
  final Map? rating;
  final double size;
  @override
  Widget build(BuildContext context) {
    final count = asInt(rating?['count']);
    final avg = rating?['average'] as num?;
    if (count == 0 || avg == null) return Text(t(context, 'noRatings'), style: TextStyle(fontSize: size, color: context.rc.muted));
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Icon(Icons.star_rounded, size: size + 4, color: _star),
      const SizedBox(width: 2),
      Text(avg.toStringAsFixed(1), style: TextStyle(fontSize: size, fontWeight: FontWeight.w800, color: context.rc.heading)),
      Text(' ($count)', style: TextStyle(fontSize: size, color: context.rc.muted)),
    ]);
  }
}

class Stars extends StatelessWidget {
  const Stars(this.value, {super.key, this.size = 16});
  final int value;
  final double size;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        for (var n = 1; n <= 5; n++) Icon(n <= value ? Icons.star_rounded : Icons.star_outline_rounded, size: size, color: n <= value ? _star : context.rc.muted),
      ]);
}

/// After delivery: rate the other side (1–5 stars + optional comment). Shows their review of you too.
/// [reviews] is `{mine, theirs, canReview}` from `/api/trips/{id}` or `/api/agency/loads/{id}`.
class TripReviewCard extends StatefulWidget {
  const TripReviewCard({super.key, required this.tripId, required this.reviews, required this.title, required this.onSaved});
  final String tripId;
  final Map reviews;
  final String title;
  final Future<void> Function() onSaved;
  @override
  State<TripReviewCard> createState() => _TripReviewCardState();
}

class _TripReviewCardState extends State<TripReviewCard> {
  late final Map? _mine = widget.reviews['mine'] as Map?;
  late int _rating = asInt(_mine?['rating']);
  late final _comment = TextEditingController(text: _mine?['comment'] as String? ?? '');
  late bool _editing = _mine == null;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final canReview = widget.reviews['canReview'] == true;
    final theirs = widget.reviews['theirs'] as Map?;
    if (!canReview && _mine == null && theirs == null) return const SizedBox.shrink();
    final c = context.rc;
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(widget.title, style: heading(context, size: 16)),
        const SizedBox(height: 10),
        if (_mine != null && !_editing) ...[
          Row(children: [
            Stars(asInt(_mine['rating']), size: 22),
            const Spacer(),
            if (canReview) TextButton(onPressed: () => setState(() => _editing = true), child: const Text('Change')),
          ]),
          if ((_mine['comment'] as String?)?.isNotEmpty == true) Text('"${_mine['comment']}"', style: TextStyle(color: c.text, fontStyle: FontStyle.italic)),
        ] else if (canReview) ...[
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var n = 1; n <= 5; n++)
              IconButton(
                iconSize: 38,
                tooltip: '$n',
                onPressed: () => setState(() => _rating = n),
                icon: Icon(n <= _rating ? Icons.star_rounded : Icons.star_outline_rounded, color: n <= _rating ? _star : c.muted),
              ),
          ]),
          const SizedBox(height: 8),
          TextField(controller: _comment, maxLength: 500, maxLines: 3, minLines: 1, textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(labelText: 'Comment (${t(context, 'optional')})', hintText: 'e.g. on time and careful with the goods')),
          const SizedBox(height: 8),
          ActionButton(
            label: _mine == null ? t(context, 'sendReview') : 'Update review',
            icon: Icons.star_rounded,
            enabled: _rating > 0,
            success: _mine == null ? 'Thanks · your review is saved' : 'Review updated',
            onPressed: () async {
              await Api.instance.post('/api/trips/${widget.tripId}/review', {'rating': _rating, if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim()});
              await widget.onSaved();
              return true;
            },
          ),
        ],
        if (theirs != null) ...[
          const Divider(height: 24),
          Text('Their review of you', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.muted)),
          const SizedBox(height: 4),
          Stars(asInt(theirs['rating'])),
          if ((theirs['comment'] as String?)?.isNotEmpty == true) Padding(padding: const EdgeInsets.only(top: 4), child: Text('"${theirs['comment']}"', style: TextStyle(color: c.text, fontStyle: FontStyle.italic))),
        ],
      ]),
    );
  }
}

/// Reviews written about you (profile screens): `[{rating, comment, createdAt, by}]`.
class ReviewList extends StatelessWidget {
  const ReviewList({super.key, required this.reviews});
  final List reviews;
  @override
  Widget build(BuildContext context) {
    if (reviews.isEmpty) return Text('No reviews yet. They appear here after delivered trips.', style: TextStyle(color: context.rc.muted));
    return Column(children: [
      for (final r in reviews.cast<Map>())
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Stars(asInt(r['rating'])), const Spacer(), Text(dateOnly(r['createdAt']), style: TextStyle(fontSize: 12, color: context.rc.muted))]),
            if ((r['comment'] as String?)?.isNotEmpty == true) Padding(padding: const EdgeInsets.only(top: 4), child: Text('"${r['comment']}"', style: TextStyle(color: context.rc.heading))),
            Text(r['by'] as String? ?? '', style: TextStyle(fontSize: 12, color: context.rc.muted)),
          ]),
        ),
    ]);
  }
}
