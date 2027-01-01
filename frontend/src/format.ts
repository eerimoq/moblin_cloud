export const formatBytes = (bytes: number) => {
  if (bytes >= 1_000_000_000) {
    return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  }
  if (bytes >= 1_000_000) {
    return `${(bytes / 1_000_000).toFixed(1)} MB`;
  }
  if (bytes >= 1_000) {
    return `${(bytes / 1_000).toFixed(0)} kB`;
  }
  return `${bytes} B`;
};

const ago = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"} ago`;

export const formatAgo = (seconds: number, now = Date.now()) => {
  const age = Math.floor(now / 1000 - seconds);
  if (age < 60) {
    return "just now";
  }
  if (age < 3_600) {
    return ago(Math.floor(age / 60), "minute");
  }
  if (age < 86_400) {
    return ago(Math.floor(age / 3_600), "hour");
  }
  const days = Math.floor(age / 86_400);
  if (days < 30) {
    return ago(days, "day");
  }
  if (days < 365) {
    return ago(Math.floor(days / 30), "month");
  }
  return ago(Math.floor(days / 365), "year");
};
