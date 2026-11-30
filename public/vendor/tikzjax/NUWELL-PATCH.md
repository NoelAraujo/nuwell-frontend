TikZJax browser runtime vendored from @rod2ik/tikzjax 1.6.0 (GPL-3.0-or-later).

Local patch: run-tex.js and run-tex.min.js skip their own gzip decompression when
Fetch reports Content-Encoding. Browsers already transparently decompress those
responses; Vite's static server marks the `.gz` TeX files with that header, so
TikZJax's second decompression otherwise fails. The original gzip files and all
other runtime assets remain from the pinned npm release. See LICENSE.
