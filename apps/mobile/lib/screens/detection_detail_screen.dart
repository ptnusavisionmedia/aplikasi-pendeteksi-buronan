import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../core/api_client.dart';
import '../core/theme.dart';
import '../models/detection.dart';
import '../state/auth_provider.dart';
import '../widgets/back_button.dart';
import '../widgets/retry_image.dart';

class _Instansi {
  final String id;
  final String nama;
  final String wilayah;

  _Instansi({required this.id, required this.nama, required this.wilayah});

  factory _Instansi.fromJson(Map<String, dynamic> json) =>
      _Instansi(id: json['id'] as String, nama: json['nama'] as String, wilayah: json['wilayah'] as String);
}

final detectionDetailProvider =
    FutureProvider.autoDispose.family<DetectionEvent, String>((ref, id) async {
  final dio = ref.read(dioProvider);
  final response = await dio.get('/detections/$id');
  return DetectionEvent.fromJson(response.data as Map<String, dynamic>);
});

const _statusLabels = {
  'CONFIRMED': 'Terkonfirmasi',
  'CONFIRMED_BY_OFFICER': 'Terkonfirmasi',
  'LOW_CONFIDENCE': 'Kemiripan Rendah',
  'MANUAL_CHECK': 'Perlu Cek Manual',
  'PENDING_CONFIRMATION': 'Menunggu Konfirmasi',
  'REJECTED_FALSE_POSITIVE': 'Ditolak',
};

final instansiListProvider = FutureProvider.autoDispose<List<_Instansi>>((ref) async {
  final dio = ref.read(dioProvider);
  final response = await dio.get('/instansi');
  return (response.data as List).map((e) => _Instansi.fromJson(e as Map<String, dynamic>)).toList();
});

class DetectionDetailScreen extends ConsumerStatefulWidget {
  final String id;

  const DetectionDetailScreen({super.key, required this.id});

  @override
  ConsumerState<DetectionDetailScreen> createState() => _DetectionDetailScreenState();
}

class _DetectionDetailScreenState extends ConsumerState<DetectionDetailScreen> {
  String? _selectedInstansiId;
  bool _escalating = false;
  String? _escalationError;
  String? _escalationSuccess;
  final _reasonController = TextEditingController();
  bool _reviewing = false;
  String? _reviewError;

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _review(String action) async {
    final reason = _reasonController.text.trim();
    if (action == 'reject' && reason.isEmpty) {
      setState(() => _reviewError = 'Isi alasan penolakan dulu.');
      return;
    }
    setState(() {
      _reviewing = true;
      _reviewError = null;
    });
    try {
      await ref.read(dioProvider).patch(
            '/detections/${widget.id}/$action',
            data: action == 'reject' ? {'reason': reason} : null,
          );
    } catch (err) {
      if (mounted) setState(() => _reviewError = apiErrorMessage(err, 'Gagal menyimpan hasil tinjauan'));
    }
    if (!mounted) return;
    // Also after a failure: "sudah ditinjau" means another officer got there first.
    ref.invalidate(detectionDetailProvider(widget.id));
    setState(() => _reviewing = false);
  }

  Future<void> _escalate() async {
    if (_selectedInstansiId == null) return;
    setState(() {
      _escalating = true;
      _escalationError = null;
    });
    final dio = ref.read(dioProvider);
    try {
      await dio.post('/escalations', data: {
        'detectionEventId': widget.id,
        'instansiTujuanId': _selectedInstansiId,
      });
      setState(() => _escalationSuccess = 'Eskalasi berhasil dibuat.');
    } catch (err) {
      setState(() => _escalationError = apiErrorMessage(err, 'Gagal membuat eskalasi'));
    } finally {
      if (mounted) setState(() => _escalating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final detailAsync = ref.watch(detectionDetailProvider(widget.id));
    final user = ref.watch(authProvider).user;

    return Scaffold(
      appBar: AppBar(leading: const AppBackButton(), title: const Text('Detail Deteksi')),
      body: SafeArea(
        child: detailAsync.when(
          data: (event) {
            final confidencePct = (event.confidenceScore * 100).round();
            return SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(18),
                    child: Stack(
                      children: [
                        if (event.evidence != null)
                          RetryImage(url: event.evidence!.fileUrl, height: 180, width: double.infinity, fit: BoxFit.cover)
                        else
                          Container(
                            height: 180,
                            width: double.infinity,
                            color: AppColors.ink.withValues(alpha: 0.85),
                            alignment: Alignment.center,
                            child: const Text('Tidak ada evidence', style: TextStyle(color: Colors.white70)),
                          ),
                        Positioned(
                          top: 12,
                          left: 12,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                            decoration: BoxDecoration(color: AppColors.coral, borderRadius: BorderRadius.circular(10)),
                            child: Text('$confidencePct% Confidence',
                                style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text(event.buronan?.nama ?? 'Tidak dikenali',
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                  Text(
                    '${event.cctvFeed?.lokasi ?? 'Upload manual'} · ${DateFormat('HH:mm, dd MMM yyyy').format(event.detectedAt)}',
                    style: const TextStyle(color: AppColors.muted, fontSize: 12),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: BentoCell(
                          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('Status', style: TextStyle(color: AppColors.muted, fontSize: 11)),
                              Text(_statusLabels[event.status] ?? event.status,
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: BentoCell(
                          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('Evidence', style: TextStyle(color: AppColors.muted, fontSize: 11)),
                              Text(event.evidence != null ? 'Tersedia' : 'Belum ada',
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  if ((user?.canEscalate ?? false) &&
                      event.status != 'CONFIRMED_BY_OFFICER' &&
                      event.status != 'REJECTED_FALSE_POSITIVE') ...[
                    const SizedBox(height: 20),
                    const Text('Tinjau Kecocokan', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    const SizedBox(height: 4),
                    const Text('Eskalasi baru bisa dikirim setelah kecocokan dikonfirmasi petugas.',
                        style: TextStyle(color: AppColors.muted, fontSize: 12)),
                    const SizedBox(height: 8),
                    if (_reviewError != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Text(_reviewError!, style: const TextStyle(color: AppColors.coral, fontSize: 12.5)),
                      ),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: _reviewing ? null : () => _review('confirm'),
                        icon: const Icon(Icons.check_rounded, size: 18),
                        label: const Text('Konfirmasi Cocok'),
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _reasonController,
                      decoration: const InputDecoration(labelText: 'Alasan penolakan (wajib bila menolak)'),
                    ),
                    const SizedBox(height: 8),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: _reviewing ? null : () => _review('reject'),
                        icon: const Icon(Icons.close_rounded, size: 18, color: AppColors.coral),
                        label: const Text('Tolak (Salah Deteksi)', style: TextStyle(color: AppColors.coral)),
                      ),
                    ),
                  ],
                  if ((user?.canEscalate ?? false) && event.status == 'CONFIRMED_BY_OFFICER') ...[
                    const SizedBox(height: 20),
                    const Text('Buat Eskalasi', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    const SizedBox(height: 8),
                    if (event.evidence == null)
                      const Text('Eskalasi butuh evidence; belum tersedia untuk deteksi ini.',
                          style: TextStyle(color: AppColors.coral, fontSize: 12.5))
                    else ...[
                      if (_escalationError != null)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Text(_escalationError!, style: const TextStyle(color: AppColors.coral, fontSize: 12.5)),
                        ),
                      if (_escalationSuccess != null)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Text(_escalationSuccess!, style: const TextStyle(color: AppColors.primary, fontSize: 12.5)),
                        ),
                      Consumer(builder: (context, ref, _) {
                        final instansiAsync = ref.watch(instansiListProvider);
                        return instansiAsync.when(
                          data: (list) => DropdownButtonFormField<String>(
                            initialValue: _selectedInstansiId,
                            decoration: const InputDecoration(labelText: 'Instansi tujuan'),
                            items: list
                                .map((i) => DropdownMenuItem(value: i.id, child: Text('${i.nama} · ${i.wilayah}')))
                                .toList(),
                            onChanged: (value) => setState(() => _selectedInstansiId = value),
                          ),
                          loading: () => const LinearProgressIndicator(),
                          error: (err, _) => Text('Gagal memuat instansi: ${apiErrorMessage(err)}'),
                        );
                      }),
                      const SizedBox(height: 12),
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton.icon(
                          onPressed: _escalating || _selectedInstansiId == null ? null : _escalate,
                          icon: const Icon(Icons.warning_amber_rounded, size: 18),
                          label: Text(_escalating ? 'Mengirim...' : 'Kirim Eskalasi'),
                          style: ElevatedButton.styleFrom(backgroundColor: AppColors.coral),
                        ),
                      ),
                    ],
                  ],
                ],
              ),
            );
          },
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => Center(child: Text('Gagal memuat data: ${apiErrorMessage(err)}')),
        ),
      ),
    );
  }
}
