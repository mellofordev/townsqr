---
title: Fifty cameras without a media server
description: How a Town shares video between browsers, and what happens when a connection drops.
date: 2026-12-29
painting: ../assets/paintings/slope.webp
---

A Town is a call inside a channel. Up to 50 people can join, and everyone can turn on a camera. Many products send that video through a media server. Ours goes from browser to browser.

The simple way to do that is for each browser to send its video to every other browser. With 50 people, that's 49 copies of the same picture leaving your laptop. Few home connections can manage it.

## Send it once, in pieces

In larger calls, your browser encodes your camera once and cuts the result into pieces. For every four pieces it makes a fifth, a repair piece calculated from the other four.

Each of the five goes to a different person in the call. We call them helpers. Each helper forwards its one piece to everyone else. Your browser sends the video roughly once, and the upload is shared across the group.

Any four of the five pieces are enough to rebuild the picture. If one helper has a bad connection, viewers don't notice.

## Check before you play

Helpers pass on video that isn't theirs, so viewers need to know it wasn't changed on the way. Your browser sends a SHA-256 digest of the video directly to each viewer. They compare it before decoding anything.

## Make the picture fit the room

Fifty large pictures would be wasted on a grid of small tiles. As more cameras turn on, each one sends a smaller picture. With three cameras, each aims for 640 × 360. With fifty, each aims for 160 × 90.

## When it doesn't work

- Small calls and older browsers use ordinary WebRTC video.
- If a viewer stops receiving the shared stream for about five seconds, that viewer switches to a direct one.
- If too few helpers remain, the whole call switches to direct video for that camera.

Our servers handle who may join and help the browsers find each other. They don't carry the video.

A full call with fifty cameras still asks a lot of a laptop. For most Towns, a handful of cameras and one shared screen is plenty.
