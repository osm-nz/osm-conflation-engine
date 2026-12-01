import type { OsmFeatureTypeShort } from '@osm-conflation-engine/cli';

const MAP = { n: 'node', w: 'way', r: 'relation' };

export const Warnings: React.FC<{
  warnings: Set<string>;
}> = ({ warnings }) => {
  if (!warnings.size) return null;

  return (
    <>
      <h3>Warnings</h3>
      <ul>
        {[...warnings].map((w) => (
          <li key={w}>
            {w.split(/\b([nwr]\d+)\b/).map((part, index) =>
              index % 2 ? (
                <a
                  // eslint-disable-next-line @eslint-react/no-array-index-key -- stable
                  key={index}
                  href={`https://osm.org/${MAP[part[0] as OsmFeatureTypeShort]}/${part.slice(1)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {part}
                </a>
              ) : (
                part
              ),
            )}
          </li>
        ))}
      </ul>
    </>
  );
};
