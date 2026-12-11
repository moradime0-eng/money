export const environment = {
  production: false,
  apiUrl: '/api/v1',
  socketUrl: '', // same-origin; Angular dev proxy forwards Socket.IO to the local API
  appName: 'آموزش همایون (توسعه)',
  maxImageSize: 10485760, // 10MB
  maxVideoSize: 5368709120, // 5GB
  allowedImageTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
  allowedVideoTypes: ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo', 'video/x-matroska'],
};