// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// https://astro.build/config
export default defineConfig({
	site: 'https://christianlarsen.github.io',
	base: '/prtf-edit',
	integrations: [
		starlight({
			title: 'PRTF-edit',
			description: 'Edit IBM i DDS printer files visually, inside VS Code: see the page you\'re changing as you change it.',
			logo: {
				src: './src/assets/prtf-icon.svg',
			},
			social: [
				{ icon: 'github', label: 'GitHub', href: 'https://github.com/christianlarsen/prtf-edit' },
			],
			editLink: {
				baseUrl: 'https://github.com/christianlarsen/prtf-edit/edit/main/manual/',
			},
			customCss: [
				'./src/styles/custom.css',
			],
			sidebar: [
				{ label: 'Home', link: '/' },
				{ label: 'Install', link: '/install/' },
				{
					label: 'Quick Start',
					link: '/quickstart/',
					badge: { variant: 'note', text: 'Start Here!' },
				},
				{ label: 'Common Changes', link: '/common-changes/' },
				{ label: 'Help and Support', link: '/help-and-support/' },
				{
					label: 'The basics',
					items: [
						{ label: 'Structure Tree', link: '/guides/structure-tree/' },
						{ label: 'Page Preview', link: '/guides/page-preview/' },
						{ label: 'Page Setup', link: '/guides/page-setup/' },
						{ label: 'Several Records at Once', link: '/guides/several-records/' },
					],
				},
				{
					label: 'Editing',
					items: [
						{ label: 'Records', link: '/guides/records/' },
						{ label: 'Fields', link: '/guides/fields/' },
						{ label: 'Constants', link: '/guides/constants/' },
						{ label: 'Position and Spacing', link: '/guides/spacing/' },
						{ label: 'Attributes and Edit Codes', link: '/guides/attributes/' },
						{ label: 'Indicators', link: '/guides/indicators/' },
						{ label: 'Referenced Fields', link: '/guides/referenced-fields/' },
					],
				},
				{
					label: 'AFPDS',
					items: [
						{ label: 'Boxes, Lines and Position', link: '/guides/afpds/' },
						{ label: 'Bar Codes and Images', link: '/guides/barcodes-images/' },
					],
				},
				{
					label: 'Reference',
					items: [
						{ label: 'Configuration', link: '/guides/configuration/' },
						{ label: 'Supported Keywords', link: '/guides/keywords/' },
					],
				},
			],
		}),
	],
});
