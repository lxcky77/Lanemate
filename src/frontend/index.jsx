import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Strong, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [items, setItems] = useState(null);

  useEffect(() => {
    invoke('getActiveWork').then(setItems);
  }, []);

  if (items === null) {
    return <Text>Loading open pull requests...</Text>;
  }

  if (items.length === 0) {
    return <Text>No open pull requests are being tracked yet.</Text>;
  }

  return (
    <Box>
      {items.map((item) => (
        <Box key={item.key} padding="space.100">
          <Text>
            <Strong>PR #{item.prId}</Strong> by {item.author}
            {item.ticket ? ` on ${item.ticket}` : ''}
          </Text>
          <Text>{item.title}</Text>
          <Text>
            {item.files.length} files changed
            {item.overlaps.length > 0
              ? `, overlaps with ${item.overlaps.map((id) => `#${id}`).join(', ')}`
              : ''}
          </Text>
        </Box>
      ))}
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
