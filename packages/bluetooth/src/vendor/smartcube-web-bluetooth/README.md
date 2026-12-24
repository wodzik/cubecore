# smartcube-web-bluetooth (vendored)

The smart-cube protocols (GAN, MoYu, QiYi, GoCube, Giiker) from
[poliva/smartcube-web-bluetooth](https://github.com/poliva/smartcube-web-bluetooth)
by Pau Oliva and Andy Fedotov, MIT licence ([LICENSE.txt](LICENSE.txt)).

Copied from commit `2077416` (version 4.1.0: GAN 251 UI and MoYu Weipo V5 AI
2x2s), without its tests: it is not published on npm, so an npm package can't
depend on it.

One change of ours, in `gan-cube-protocol.ts` (`hadMove`, marked "cubecore"):
the first move after the cube lay idle for more than a minute keeps the local
interval, not the cube's rolled-over one.

To update: copy `src/` (without `*.test.ts`, `__snapshots__` and `test/`) from
a newer commit over this folder, put that change back, and note the commit here.
