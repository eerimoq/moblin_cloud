export const filtersOf = (filters: unknown): Record<string, boolean> => {
  const on: Record<string, boolean> = {};
  if (Array.isArray(filters)) {
    for (let index = 0; index + 1 < filters.length; index += 2) {
      const key = filters[index];
      if (key && typeof key === "object") {
        const name = Object.keys(key)[0];
        if (name) {
          on[name] = filters[index + 1] === true;
        }
      }
    }
  }
  return on;
};

export const formatBits = (bitsPerSecond: number) =>
  bitsPerSecond >= 1_000_000
    ? `${(bitsPerSecond / 1_000_000).toFixed(1)} Mbps`
    : `${Math.round(bitsPerSecond / 1000)} kbps`;

export const formatBytesPerSecond = (speed: number) => {
  if (speed < 1000) {
    return `${speed} bps`;
  }
  if (speed < 1_000_000) {
    return `${Math.round(speed / 1000)} Kbps`;
  }
  if (speed < 1_000_000_000) {
    return `${Number((speed / 1_000_000).toFixed(1))} Mbps`;
  }
  return `${Number((speed / 1_000_000_000).toFixed(2))} Gbps`;
};

export const quickButtonNameMatchesFilter = (name: string, filter: string) => {
  const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);
  const filterWords = words(filter);
  const nameWords = words(name);
  for (let start = 0; start <= nameWords.length - filterWords.length; start++) {
    if (filterWords.every((word, index) => nameWords[start + index]!.startsWith(word))) {
      return true;
    }
  }
  return false;
};
