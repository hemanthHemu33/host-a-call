import connecto from '@connecto/eslint-config';

export default [
  { ignores: ['.tmp-test-services/**', 'apps/mobile/.tmp-bonus-web/**'] },
  ...connecto,
  {
    files: ['backend/samvad-api/**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: './backend/samvad-api/tsconfig.eslint.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['backend/samvad-api/src/**/*module.ts'],
    rules: {
      '@typescript-eslint/no-extraneous-class': [
        'error',
        { allowWithDecorator: true },
      ],
    },
  },
];
