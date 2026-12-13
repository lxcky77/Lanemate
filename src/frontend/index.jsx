import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Code,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// The Lanemate page. It shows what the resolver `getTrackedPullRequests` returns (see
// src/lanemate.js for the shape): the overlapping pairs first, then every tracked pull request.

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised',
  borderRadius: 'border.radius',
  padding: 'space.200',
});

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// The number of a pull request, as a link when Bitbucket gave its address
const PullRequestNumber = ({ pullRequest }) =>
  pullRequest.url ? (
    <Link href={pullRequest.url} openNewTab>
      #{pullRequest.prId}
    </Link>
  ) : (
    <Text>#{pullRequest.prId}</Text>
  );

// One side of an overlapping pair
const Side = ({ pullRequest }) => (
  <Inline space="space.100" alignBlock="center" shouldWrap>
    <PullRequestNumber pullRequest={pullRequest} />
    <Text>
      <Strong>{pullRequest.title}</Strong>
    </Text>
    <Text color="color.text.subtle">by {pullRequest.author}</Text>
  </Inline>
);

const Reason = ({ overlap }) =>
  overlap.kind === 'ticket' ? (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Text>Both work on</Text>
      <Lozenge appearance="inprogress" isBold>
        {overlap.ticket}
      </Lozenge>
    </Inline>
  ) : (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Text>Both change</Text>
      {overlap.files.map((file) => (
        <Code key={file}>{file}</Code>
      ))}
      {overlap.moreFiles > 0 ? <Text color="color.text.subtle">+ {overlap.moreFiles} more</Text> : null}
    </Inline>
  );

const OverlapCard = ({ overlap, byNumber }) => (
  <Box xcss={cardStyle}>
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance="moved" isBold>
          {overlap.kind === 'ticket' ? 'Same ticket' : 'Same files'}
        </Lozenge>
      </Inline>
      <Side pullRequest={byNumber.get(overlap.first)} />
      <Side pullRequest={byNumber.get(overlap.second)} />
      <Reason overlap={overlap} />
    </Stack>
  </Box>
);

const head = {
  cells: [
    { key: 'pullRequest', content: 'Pull request' },
    { key: 'author', content: 'Author' },
    { key: 'branch', content: 'Branch' },
    { key: 'ticket', content: 'Ticket' },
    { key: 'files', content: 'Files changed' },
    { key: 'status', content: 'Status' },
  ],
};

const rowOf = (pullRequest) => ({
  key: `pr-${pullRequest.prId}`,
  cells: [
    {
      key: 'pullRequest',
      content: (
        <Inline space="space.100" alignBlock="center">
          <PullRequestNumber pullRequest={pullRequest} />
          <Text>{pullRequest.title}</Text>
        </Inline>
      ),
    },
    { key: 'author', content: <Text>{pullRequest.author}</Text> },
    { key: 'branch', content: <Code>{pullRequest.branch}</Code> },
    {
      key: 'ticket',
      content: pullRequest.ticket ? <Lozenge>{pullRequest.ticket}</Lozenge> : <Text color="color.text.subtlest">None</Text>,
    },
    {
      key: 'files',
      content:
        pullRequest.fileCount === null ? (
          <Text color="color.text.subtlest">Not read yet</Text>
        ) : (
          <Text>{pullRequest.fileCount}</Text>
        ),
    },
    {
      key: 'status',
      content:
        pullRequest.overlapsWith.length > 0 ? (
          <Lozenge appearance="moved">Overlaps with {pullRequest.overlapsWith.map((id) => `#${id}`).join(', ')}</Lozenge>
        ) : (
          <Lozenge appearance="success">Clear</Lozenge>
        ),
    },
  ],
});

const App = () => {
  // null while loading, 'failed' when the data could not be read
  const [data, setData] = useState(null);

  const load = useCallback(() => {
    setData(null);
    invoke('getTrackedPullRequests')
      .then(setData)
      .catch(() => setData('failed'));
  }, []);

  useEffect(load, [load]);

  if (data === null) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" label="Loading" />
        <Text>Loading open pull requests</Text>
      </Inline>
    );
  }

  const reload = <Button onClick={load}>Reload</Button>;

  if (data === 'failed') {
    return (
      <Stack space="space.200" alignInline="start">
        <SectionMessage appearance="error" title="Lanemate could not load the open pull requests">
          <Text>Bitbucket or the app's storage did not answer. Try again in a moment.</Text>
        </SectionMessage>
        {reload}
      </Stack>
    );
  }

  const { pullRequests, overlaps } = data;

  if (pullRequests.length === 0) {
    return (
      <EmptyState
        header="No open pull requests are tracked yet"
        description="Lanemate starts tracking a pull request when it is opened or gets a new commit. Open two pull requests that change the same file, and the overlap shows up here."
        primaryAction={reload}
      />
    );
  }

  const byNumber = new Map(pullRequests.map((pullRequest) => [pullRequest.prId, pullRequest]));

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.150" alignBlock="center">
          <Inline space="space.050" alignBlock="center">
            <Badge appearance="primary">{pullRequests.length}</Badge>
            <Text>{pullRequests.length === 1 ? 'open pull request' : 'open pull requests'}</Text>
          </Inline>
          <Inline space="space.050" alignBlock="center">
            <Badge appearance={overlaps.length > 0 ? 'important' : 'added'}>{overlaps.length}</Badge>
            <Text>{overlaps.length === 1 ? 'overlap' : 'overlaps'}</Text>
          </Inline>
        </Inline>
        {reload}
      </Inline>

      <Stack space="space.150">
        <Heading as="h2" size="medium">
          Overlaps
        </Heading>
        {overlaps.length === 0 ? (
          <SectionMessage appearance="success" title="No overlaps">
            <Text>No two open pull requests change the same file or work on the same Jira ticket.</Text>
          </SectionMessage>
        ) : (
          <Stack space="space.150">
            <Text color="color.text.subtle">
              {plural(overlaps.length, 'pair', 'pairs')} of open pull requests could get in each other's way.
            </Text>
            {overlaps.map((overlap) => (
              <OverlapCard key={`${overlap.first}-${overlap.second}`} overlap={overlap} byNumber={byNumber} />
            ))}
          </Stack>
        )}
      </Stack>

      <Stack space="space.150">
        <Heading as="h2" size="medium">
          Open pull requests
        </Heading>
        <DynamicTable head={head} rows={pullRequests.map(rowOf)} />
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
