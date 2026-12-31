import { useId } from 'react';
import type { QuestPerson } from '@phuot/shared';

/** A small drawn portrait, using only the authored age and clothing data. */
export function PersonFace({ person }: { person: QuestPerson }) {
  const clip = useId();
  const hair = person.older ? '#d5d5d0' : '#343047';
  const long = person.hair === 'long' || person.hair === 'bob';
  const hat = person.headwear;
  return (
    <svg className="journal-face" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <circle cx="32" cy="32" r="31" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <circle cx="32" cy="32" r="32" fill="#dce9d4" />
        {long && <path d="M14 24Q13 6 32 7Q51 6 50 24L53 49H11Z" fill={hair} />}
        {person.hair === 'ponytail' && <ellipse cx="48" cy="31" rx="8" ry="17" fill={hair} />}
        {person.hair === 'twin-buns' && (
          <g fill={hair}>
            <circle cx="16" cy="15" r="8" />
            <circle cx="48" cy="15" r="8" />
          </g>
        )}
        <path d="M7 67Q9 45 27 44H37Q55 45 57 67" fill={person.coat} />
        <path d="M27 39V47Q32 53 37 47V39" fill="#f1bf98" />
        <ellipse cx="32" cy="28" rx="17" ry="20" fill="#f6cfaa" />
        <path
          d={
            person.hair === 'side-part'
              ? 'M15 25Q10 8 31 7Q51 6 49 25L38 14Q26 25 15 25'
              : person.hair === 'crew'
                ? 'M15 20Q16 5 32 7Q48 5 49 20L43 16H21Z'
                : 'M15 23Q11 7 31 6Q51 6 49 25L40 15L31 20L23 16Z'
          }
          fill={hair}
        />
        {person.hair === 'curly' && (
          <g fill={hair}>
            <circle cx="17" cy="16" r="6" />
            <circle cx="25" cy="10" r="6" />
            <circle cx="36" cy="10" r="6" />
            <circle cx="46" cy="16" r="6" />
          </g>
        )}
        {hat && (
          <g fill={hat.paint}>
            {hat.kind === 'cap' && <path d="M12 21Q13 4 32 5Q50 5 51 21H57V25H13Z" />}
            {hat.kind === 'beret' && (
              <path d="M12 19Q7 9 28 5Q48 1 52 17L47 23H17ZM31 5L34 1L37 6Z" />
            )}
            {hat.kind === 'straw-hat' && (
              <>
                <path d="M17 20L23 6H40L47 20Z" />
                <ellipse cx="32" cy="22" rx="29" ry="5" />
                <path d="M19 16H45" stroke="#fff6e3" strokeWidth="3" />
              </>
            )}
            {hat.kind === 'headscarf' && (
              <>
                <path d="M12 27Q8 3 31 3Q55 3 52 28L45 16Q32 9 19 18Z" />
                <path d="M15 37L8 55L26 45M49 37L55 55L38 45" />
                <path d="M19 11L23 7M30 8L33 5M40 10L43 7" stroke="#fff6e3" strokeWidth="3" />
              </>
            )}
          </g>
        )}
        <g fill="none" stroke="#343047" strokeWidth="1.8" strokeLinecap="round">
          <path d="M24 29h1M39 29h1M27 38Q32 42 37 37" />
          {person.glasses && (
            <>
              <circle cx="24" cy="29" r="7" />
              <circle cx="40" cy="29" r="7" />
              <path d="M31 28h2M15 27h2M47 27h2" />
            </>
          )}
          {person.older && (
            <path d="M19 35l3 1M42 36l3-1M27 23h10" stroke="#9a6a55" strokeWidth="1" />
          )}
        </g>
      </g>
    </svg>
  );
}
