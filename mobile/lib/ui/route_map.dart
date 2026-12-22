import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/format.dart';
import '../core/theme.dart';

/// OSM map with the planned route, pickup (teal), drop (amber) and, when known, the truck.
class RouteMap extends StatelessWidget {
  const RouteMap({super.key, required this.load, this.truck, this.trail = const [], this.height = 220});
  final Map load;
  final LatLng? truck;
  final List<LatLng> trail;
  final double height;

  static List<LatLng> routeOf(Map load) {
    final g = load['routeGeometry'];
    if (g is! List) return [];
    return [for (final p in g) if (p is List && p.length >= 2) LatLng(asDouble(p[0]), asDouble(p[1]))];
  }

  @override
  Widget build(BuildContext context) {
    final pickup = LatLng(asDouble(load['pickupLat']), asDouble(load['pickupLng']));
    final drop = LatLng(asDouble(load['dropLat']), asDouble(load['dropLng']));
    final route = routeOf(load);
    final points = [pickup, drop, ...route, ?truck];
    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: SizedBox(
        height: height,
        child: FlutterMap(
          options: MapOptions(
            initialCameraFit: CameraFit.coordinates(coordinates: points, padding: const EdgeInsets.all(36)),
            interactionOptions: const InteractionOptions(flags: InteractiveFlag.pinchZoom | InteractiveFlag.drag | InteractiveFlag.doubleTapZoom),
          ),
          children: [
            TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'tech.rihlatrans.rihla'),
            PolylineLayer(polylines: [
              if (route.length > 1) Polyline(points: route, strokeWidth: 4, color: RC.teal.withValues(alpha: .75)),
              if (trail.length > 1) Polyline(points: trail, strokeWidth: 4, color: RC.navy),
            ]),
            MarkerLayer(markers: [
              Marker(point: pickup, width: 30, height: 30, child: const _Pin(color: RC.teal, icon: Icons.trip_origin)),
              Marker(point: drop, width: 30, height: 30, child: const _Pin(color: RC.amber, icon: Icons.flag_rounded)),
              if (truck != null) Marker(point: truck!, width: 40, height: 40, child: const _Pin(color: RC.navy, icon: Icons.local_shipping_rounded, size: 40)),
            ]),
            const Align(
              alignment: Alignment.bottomRight,
              child: ColoredBox(color: Color(0xB3FFFFFF), child: Padding(padding: EdgeInsets.symmetric(horizontal: 4, vertical: 1), child: Text('© OpenStreetMap', style: TextStyle(fontSize: 10, color: Colors.black87)))),
            ),
          ],
        ),
      ),
    );
  }
}

class _Pin extends StatelessWidget {
  const _Pin({required this.color, required this.icon, this.size = 30});
  final Color color;
  final IconData icon;
  final double size;
  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(color: color, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2.5), boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4)]),
        child: Icon(icon, color: Colors.white, size: size * .5),
      );
}

/// Opens Google Maps (or the phone's map app) with directions to a point.
Future<void> navigateTo(double lat, double lng) async {
  final uri = Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$lat,$lng&travelmode=driving');
  await launchUrl(uri, mode: LaunchMode.externalApplication);
}
