import { Suspense, lazy, use } from 'react';
import { AuthGateway } from '../../components/AuthGateway.js';
import { FullPageLoading } from '../../components/FullPageLoading.js';
import { PageNotFound } from '../../components/PageNotFound.js';
import { AuthContext } from '../../context/AuthContext.js';
import { LocaleContext } from '../../context/LocaleContext.js';
import fullPageClasses from '../../components/FullPage.module.css';
import { ImportStep } from './ImportStep/ImportStep.js';

const LazyGtfsApp = lazy(() => import('@osm-conflation-engine/osm-gtfs-sync'));
const LazyNoRefPage = lazy(() => import('../NoRefPage/index.js'));

const GtfsPage: React.FC<{ code: string }> = ({ code }) => {
  const { user } = use(AuthContext);
  const { $, $$ } = use(LocaleContext);

  return (
    <LazyGtfsApp
      code={code}
      username={user!.display_name}
      $={$}
      $$={$$}
      ImportStep={ImportStep}
    />
  );
};

export const SpecialFlow: React.FC<{ refTag: string }> = ({ refTag }) => {
  const [, type, id] = refTag!.split('::');

  if (type === 'noref') {
    return (
      <Suspense fallback={<FullPageLoading />}>
        <LazyNoRefPage />
      </Suspense>
    );
  }

  if (type === 'gtfs') {
    return (
      <AuthGateway className={fullPageClasses.fullPage}>
        <GtfsPage code={id!} />
      </AuthGateway>
    );
  }

  return <PageNotFound />;
};
