// The content policy blocks data: URLs, so the images must stay separate files.
import dark from '../assets/logo-dark.svg?no-inline';
import light from '../assets/logo-light.svg?no-inline';

export function Logo() {
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      <img
        src={light}
        alt="npm-hunter"
        width={1490}
        height={255}
        className="h-8 w-auto"
      />
    </picture>
  );
}
