const demoProductSvg = /^\/products\/(blanket|board|bowl|candle|clock|kettle|lamp|mug|notebook|planter|tote|towel)\.svg$/;

export function ProductImage({ src, alt = "", loading }: {
  src: string | null;
  alt?: string;
  loading?: "eager" | "lazy";
}) {
  if (!src) return null;

  const url = src.replace(demoProductSvg, "/products/$1.webp");
  return <img src={url} alt={alt} loading={loading} className="size-full object-cover" />;
}
