import { asset } from "../asset";

export type FeatureVideo = { id: string; thumbnail: string };

export const featureVideos = {
  soundBoard: { id: "qJaUdIUuIhM", thumbnail: "sound-board" },
  webcamInObs: { id: "_4ISwYTKV3s", thumbnail: "webcam-in-obs" },
  chatSnapshotsToDiscord: { id: "MHUT8al6Wg8", thumbnail: "chat-snapshots-to-discord" },
  twitchRaid: { id: "r-60-f4prss", thumbnail: "twitch-raid" },
  zoomAndSceneControls: { id: "5v07BwaDe0s", thumbnail: "zoom-and-scene-controls" },
  findQuickButtons: { id: "QWYT2eC-cio", thumbnail: "find-quick-buttons" },
  widgetPositioning: { id: "LvI8mal2Rk4", thumbnail: "widget-positioning" },
  reactions: { id: "2nCTa-3D9vM", thumbnail: "reactions" },
} as const satisfies Record<string, FeatureVideo>;

export const allFeatureVideos: FeatureVideo[] = [
  featureVideos.reactions,
  featureVideos.widgetPositioning,
  featureVideos.findQuickButtons,
  featureVideos.webcamInObs,
  featureVideos.chatSnapshotsToDiscord,
  featureVideos.soundBoard,
  featureVideos.twitchRaid,
  featureVideos.zoomAndSceneControls,
];

export const featureVideoUrl = (video: FeatureVideo) =>
  `https://www.youtube.com/shorts/${video.id}`;

export const featureVideoThumbnailUrl = (video: FeatureVideo) =>
  asset(`feature-videos/${video.thumbnail}.jpg`);
