const q = encodeURIComponent;

export const shareLinks = {
  discord: "https://discord.com/app",
  x: (link: string, text: string) => `https://x.com/intent/post?text=${q(text)}&url=${q(link)}`,
  reddit: (link: string, text: string) =>
    `https://www.reddit.com/submit?url=${q(link)}&title=${q(text)}`,
  googleMaps: (latitude: number, longitude: number) =>
    `https://www.google.com/maps/search/?api=1&query=${q(`${latitude},${longitude}`)}`,
  whatsapp: (link: string, text: string) => `https://wa.me/?text=${q(`${text} ${link}`)}`,
};

export const sharedLink = (address: string, base: string, backend: string) => {
  const url = new URL(address);
  const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length - 1) : url.pathname;
  const place = url.hash.slice(1);
  const query = [url.search.slice(1), /^[\w/-]+$/.test(place) ? `place=${place}` : ""]
    .filter(Boolean)
    .join("&");
  return `${new URL(`${backend}/share${path}`, url).href}${query ? `?${query}` : ""}`;
};
