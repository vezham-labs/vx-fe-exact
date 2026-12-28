package app.vezham.lab;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.UUID;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

final class FixtureFiles {
    private static final int MAX_BYTES = 256 * 1024;
    private static final int MAX_ENCODED = 24576;
    private static final byte[] HEADER = "SQLite format 3\0".getBytes(StandardCharsets.US_ASCII);

    private static void require(boolean ok) {
        if (!ok) throw new IllegalStateException("Not a closed test fixture");
    }

    private static boolean absent(Path file) {
        return Files.notExists(file, LinkOption.NOFOLLOW_LINKS);
    }

    private static void closed(Path file) {
        for (String suffix : new String[]{"-wal", "-shm", "-journal"}) {
            require(absent(file.resolveSibling(file.getFileName() + suffix)));
        }
    }

    private static byte[] checked(byte[] bytes) {
        require(bytes.length >= 512 && bytes.length <= MAX_BYTES);
        require(Arrays.equals(HEADER, Arrays.copyOf(bytes, HEADER.length)));
        return bytes;
    }

    private static byte[] decode(String wire) throws IOException {
        require(wire.length() <= MAX_ENCODED);
        try (GZIPInputStream in = new GZIPInputStream(
                new ByteArrayInputStream(Base64.getUrlDecoder().decode(wire)))) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            for (int n; (n = in.read(chunk)) != -1;) {
                require(out.size() + n <= MAX_BYTES);
                out.write(chunk, 0, n);
            }
            return checked(out.toByteArray());
        }
    }

    static String encode(byte[] bytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(out)) {
            gzip.write(checked(bytes));
        }
        String result = Base64.getUrlEncoder().withoutPadding().encodeToString(out.toByteArray());
        require(result.length() <= MAX_ENCODED);
        return result;
    }

    private static String fingerprint(byte[] value) throws Exception {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(value));
    }

    // Start with an empty sandbox. Each later seed requires the digest of the last closed export.
    static String exchange(Path file, String run, String seed, String previous) throws Exception {
        require(run != null && run.matches("[a-f0-9]{32}"));
        Path owner = file.resolveSibling("lab-owner");
        byte[] marker = run.getBytes(StandardCharsets.US_ASCII);
        closed(file);
        if (absent(owner)) {
            require(seed != null && previous == null && absent(file));
            byte[] data = decode(seed);
            Files.write(owner, marker, StandardOpenOption.CREATE_NEW);
            Files.write(file, data, StandardOpenOption.CREATE_NEW);
            return fingerprint(data);
        }
        require(Files.isRegularFile(owner, LinkOption.NOFOLLOW_LINKS) && Files.size(owner) == marker.length);
        require(Arrays.equals(Files.readAllBytes(owner), marker));
        require(Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) && Files.size(file) <= MAX_BYTES);
        byte[] current = checked(Files.readAllBytes(file));
        closed(file);
        if (seed == null) return encode(current);
        require(fingerprint(current).equals(previous));
        byte[] data = decode(seed);
        Path retained = file.resolveSibling("retained-" + UUID.randomUUID());
        Files.move(file, retained);
        Files.write(file, data, StandardOpenOption.CREATE_NEW);
        return fingerprint(data);
    }
}
