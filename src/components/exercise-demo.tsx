/** Silent looping demonstration. Decorative (empty alt) when `name` is empty; still image under reduced motion. */
export function ExerciseDemo({ slug, name }: { slug: string; name: string }) {
  return (
    <picture className="ex-demo">
      <source media="(prefers-reduced-motion: reduce)" srcSet={`/exercises/${slug}.png`} />
      <img src={`/exercises/${slug}.gif`} alt={name && `הדגמה של ${name}. השרירים העובדים מסומנים באדום.`} width={480} height={480} loading="lazy" decoding="async" />
    </picture>
  );
}
