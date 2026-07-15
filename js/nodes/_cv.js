// Shared plumbing for the AI vision nodes (POSE / HAND / FACEMESH / DETECT /
// SEGMENT). These load Google's MediaPipe Tasks-Vision from a CDN at runtime,
// so — unlike every other node — they REQUIRE an internet connection and only
// run on a secure context (localhost counts). The underscore prefix keeps this
// file out of the node auto-registration list.
import { THREE } from '../node-kit.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';

// The whole tasks-vision ESM bundle, loaded once and shared.
let _vision = null;
export function loadVision() {
  if (!_vision) _vision = import(/* @vite-ignore */ `${MP}/+esm`);
  return _vision;
}

// WASM fileset resolver, resolved once.
let _fileset = null;
export async function getFileset() {
  const vision = await loadVision();
  if (!_fileset) _fileset = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
  return _fileset;
}

// Model .task asset URLs (Google's hosted models).
export const MODELS = {
  pose: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  hand: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
  face: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task',
  object: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.task',
  segment: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.task',
};

// One webcam shared by every vision node, ref-counted so the last one to stop
// releases the device.
let cam = null;
export async function acquireCamera() {
  if (!cam) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
    const video = document.createElement('video');
    video.srcObject = stream; video.muted = true; video.playsInline = true;
    await video.play().catch(() => {});
    cam = { video, stream, refs: 0 };
  }
  cam.refs++;
  return cam.video;
}
export function releaseCamera() {
  if (!cam) return;
  if (--cam.refs <= 0) { cam.stream.getTracks().forEach((t) => t.stop()); cam = null; }
}

// A 2D canvas + CanvasTexture that a node draws its overlay into each frame.
export function makeCanvasTex(w = 1280, h = 720) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  return { canvas, ctx, tex };
}

// MediaPipe VIDEO mode needs a strictly-increasing timestamp (ms).
export function nextTs(st) {
  const t = Math.max(performance.now(), (st.lastTs || 0) + 1);
  st.lastTs = t;
  return t;
}

// Upload the node's canvas and cover-fit it into the node's output RT.
export function blit(node, engine, st) {
  st.cv.tex.needsUpdate = true;
  return engine.renderVideoFit(node, { videoWidth: st.cv.canvas.width, videoHeight: st.cv.canvas.height }, st.cv.tex);
}

// Tear down a vision node: close the model and drop the camera reference.
export function stopCV(st) {
  if (!st) return;
  if (st.model) { try { st.model.close(); } catch { /* already gone */ } st.model = null; }
  if (st.camAcquired) { releaseCamera(); st.camAcquired = false; }
  st.on = false; st.ready = false; st.video = null;
}
