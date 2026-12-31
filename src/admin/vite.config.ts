import { mergeConfig, type UserConfig } from 'vite';

export default (config: UserConfig) => {
  // The root react-router-dom stays on v6 to satisfy Strapi's admin peer dependency
  // while react-router is overridden to the patched v7 release. Route the admin
  // bundle directly to react-router v7, whose API is compatible with Strapi's usage.
  const merged = mergeConfig(config, {
    resolve: {
      alias: [{ find: /^react-router-dom$/, replacement: 'react-router' }],
    },
  });

  if (merged.optimizeDeps?.include) {
    merged.optimizeDeps.include = merged.optimizeDeps.include.filter(
      (dep) => dep !== 'react-router-dom'
    );

    if (!merged.optimizeDeps.include.includes('react-router')) {
      merged.optimizeDeps.include.push('react-router');
    }
  }

  return merged;
};
