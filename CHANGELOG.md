# Changelog

All notable changes to PlanWeave are documented in this file. Release Please maintains future entries from Conventional Commits.

## [1.5.0](https://github.com/wrjvszq/PlanWeave-Public/compare/v1.4.1...v1.5.0) (2026-07-30)


### Features

* add Windows local runtime foundation ([5de9b85](https://github.com/wrjvszq/PlanWeave-Public/commit/5de9b851632e1f4eef12519f6b4e3f73449962ae))
* host PlanWeave in Windows WebView2 ([77631c8](https://github.com/wrjvszq/PlanWeave-Public/commit/77631c8113498b76af9acc0447d751651841503f))
* package portable Windows client ([79e89d4](https://github.com/wrjvszq/PlanWeave-Public/commit/79e89d44f9b86f0e5efc7a6aebf4c773466e8b0c))
* publish Windows portable releases ([e52956d](https://github.com/wrjvszq/PlanWeave-Public/commit/e52956d1242578cd4a61f4fc6079ae8c40e7dc56))


### Bug Fixes

* align Windows package smoke contract ([89437cc](https://github.com/wrjvszq/PlanWeave-Public/commit/89437ccf94a9893de9c13cdd3ac53ab18a62521d))
* harden Windows host lifecycle and navigation ([c82498a](https://github.com/wrjvszq/PlanWeave-Public/commit/c82498af0ad150b33e33dbecdb10e342de2f73ff))
* harden Windows local server lifecycle ([27a974d](https://github.com/wrjvszq/PlanWeave-Public/commit/27a974dd9a0e206a272a091eccbccb718797e0dd))
* harden Windows packaging retries ([68d38fe](https://github.com/wrjvszq/PlanWeave-Public/commit/68d38fe67a99911d39c13cad814f915c92f77986))
* keep Windows CI smoke headless ([0178247](https://github.com/wrjvszq/PlanWeave-Public/commit/01782479108c5096a5d5328353b74c760d714c7e))
* make native web builds portable ([f970746](https://github.com/wrjvszq/PlanWeave-Public/commit/f97074662512621a45799c351ed0dd9cade5861e))
* normalize Windows server startup timeout ([0d3f0b1](https://github.com/wrjvszq/PlanWeave-Public/commit/0d3f0b1e4ba995865063e849df649402dd667097))
* serialize Windows host shutdown ([68796eb](https://github.com/wrjvszq/PlanWeave-Public/commit/68796eb8dec5c412c5d98fbfc0ccb80eadcc3bc1))

## [1.4.1](https://github.com/wrjvszq/PlanWeave-Public/compare/v1.4.0...v1.4.1) (2026-07-22)


### Bug Fixes

* initialize public release automation ([eddf055](https://github.com/wrjvszq/PlanWeave-Public/commit/eddf0550d842ae4575f2c761ef7eb2166a2af39e))

## [1.4.0](https://github.com/wrjvszq/PlanWeave/compare/v1.3.1...v1.4.0) (2026-07-22)


### Features

* add historical unfinished summary ([6122438](https://github.com/wrjvszq/PlanWeave/commit/61224385518f2b576c81c713806c6028dcbc1a47))
* add month time status rules ([a277d2e](https://github.com/wrjvszq/PlanWeave/commit/a277d2eac3c5f2a99281872a8baefd6c482f2ce4))
* add week and day planning drilldown ([d84c904](https://github.com/wrjvszq/PlanWeave/commit/d84c904c8a7a91b21ec0c4173b459df89d192bdb))
* automate releases with Release Please ([96a605d](https://github.com/wrjvszq/PlanWeave/commit/96a605d5dce1ab532cdd870d27e5cf6fef1a7dd2))
* derive rolling five-column window ([42cf1ea](https://github.com/wrjvszq/PlanWeave/commit/42cf1eaeee6e55f3f05563c9de12d0c640de2fe7))
* fill viewport with responsive board ([3038d6f](https://github.com/wrjvszq/PlanWeave/commit/3038d6fe4af7c6b5ff7a6368f897437d575cc05e))
* normalize automatic yearly month columns ([6fafb97](https://github.com/wrjvszq/PlanWeave/commit/6fafb971909f30f905021bd29bafaf1d79e1f1b3))
* normalize five-column layout data ([c7f1aca](https://github.com/wrjvszq/PlanWeave/commit/c7f1aca43f4ba0673aa4cbc2f423085829710f38))
* persist five-column layout migration ([9d36491](https://github.com/wrjvszq/PlanWeave/commit/9d36491501207663497c24118727d0b7c0007ee8))
* persist managed month metadata ([040daf4](https://github.com/wrjvszq/PlanWeave/commit/040daf420c18a55dffe94473ec210a81ac511bdb))
* refresh standalone macOS icon ([c14315b](https://github.com/wrjvszq/PlanWeave/commit/c14315bad873f1acb0981615d80438733cdd5333))
* render current month and overdue tasks ([93da13c](https://github.com/wrjvszq/PlanWeave/commit/93da13cf758a719df64631b6c9fdd4aadd8e09e1))
* render default five-column board ([a0e2086](https://github.com/wrjvszq/PlanWeave/commit/a0e208622d481e78ff5b39ee9d3cbbe16e42840a))
* ship complete automatic month templates ([b9a8f72](https://github.com/wrjvszq/PlanWeave/commit/b9a8f72c8f7688b8fabc09fc599836c91c67df99))


### Bug Fixes

* align historical drag targets ([b575d84](https://github.com/wrjvszq/PlanWeave/commit/b575d844decb3867d6b36f092e487403d077669d))
* build web assets before native clients ([8383ade](https://github.com/wrjvszq/PlanWeave/commit/8383adec0a905836e3b98c2558600540d84f7597))
* enforce managed month boundaries ([619414c](https://github.com/wrjvszq/PlanWeave/commit/619414ce6cc22329f11a89d2da57e53e95a91e29))
* harden five-column layout normalization ([2d24e90](https://github.com/wrjvszq/PlanWeave/commit/2d24e909d17af990fec14cf85ef077d070a62b11))
* keep summary cards out of virtual drop targets ([06db4d8](https://github.com/wrjvszq/PlanWeave/commit/06db4d8811368cf065b8560a1b8f9e411b4002eb))
* make schedule navigation deterministic ([e993e70](https://github.com/wrjvszq/PlanWeave/commit/e993e703e0f9545b63a2ebd94e427b59d26889a5))
* narrow touch drop targets ([8b8662c](https://github.com/wrjvszq/PlanWeave/commit/8b8662c43eb080a4876bbcaed5dc61db4443d53c))
* persist macOS board data locally ([baeb9d3](https://github.com/wrjvszq/PlanWeave/commit/baeb9d3b34f80cb29b15831f9105b4f9a1ad53e7))
* validate layout version in client ([b740c32](https://github.com/wrjvszq/PlanWeave/commit/b740c324e1de8f8e533de77a7d6414dd530135c5))
* wire explicit rolling month context ([ba45aaf](https://github.com/wrjvszq/PlanWeave/commit/ba45aaff9154fe2be78cbf1eb50268a78ab2ef66))

## [1.3.1](https://github.com/wrjvszq/PlanWeave/releases/tag/v1.3.1)

This is the baseline for automated releases. Earlier release notes remain available on GitHub Releases.
