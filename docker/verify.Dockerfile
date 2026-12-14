FROM node:24-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    NEXT_TELEMETRY_DISABLED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

RUN apt-get update -qq && \
    apt-get install -y -qq --no-install-recommends \
      postgresql-15 \
      postgresql-15-pgtap \
      libtap-parser-sourcehandler-pgtap-perl \
      python3-openpyxl \
      openssl \
      jq && \
    rm -rf /var/lib/apt/lists/*

# Preinstall Playwright Chromium and OS dependencies matching package.json (@playwright/test 1.63.0).
RUN npx -y playwright@1.63.0 install --with-deps chromium && \
    chmod -R a+rX /ms-playwright
