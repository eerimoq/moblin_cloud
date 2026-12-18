const q = encodeURIComponent;

export const shareLinks = {
  discord: "https://discord.com/app",
  x: (link: string, text: string) => `https://x.com/intent/post?text=${q(text)}&url=${q(link)}`,
  whatsapp: (link: string, text: string) => `https://wa.me/?text=${q(`${text} ${link}`)}`,
};
