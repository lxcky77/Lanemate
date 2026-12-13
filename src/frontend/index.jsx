import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Inline, Lozenge, Stack, Strong, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const PullRequest = ({ item }) => (
  <Box padding="space.100">
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Text>
          <Strong>PR #{item.prId}</Strong> {item.title}
        </Text>
        {item.ticket ? <Lozenge>{item.ticket}</Lozenge> : null}
      </Inline>
      <Text>
        {item.author} · {item.branch} · {item.files.length} {item.files.length === 1 ? 'file' : 'files'} changed
      </Text>
      {item.overlaps.length > 0 ? (
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance="moved">Overlap</Lozenge>
          <Text>with {item.overlaps.map((id) => `#${id}`).join(', ')}</Text>
        </Inline>
      ) : (
        <Lozenge appearance="success">No overlap</Lozenge>
      )}
    </Stack>
  </Box>
);

const App = () => {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    invoke('getActiveWork')
      .then(setItems)
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return <Text>Lanemate could not load open pull requests. Try reloading the page.</Text>;
  }

  if (items === null) {
    return <Text>Loading open pull requests...</Text>;
  }

  if (items.length === 0) {
    return <Text>No open pull requests are being tracked yet.</Text>;
  }

  return (
    <Stack space="space.100">
      <Text>
        {items.length} open {items.length === 1 ? 'pull request' : 'pull requests'} in this repository.
      </Text>
      {items.map((item) => (
        <PullRequest key={item.key} item={item} />
      ))}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
