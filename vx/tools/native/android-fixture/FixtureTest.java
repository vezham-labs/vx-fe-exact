package app.vezham.lab;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;

public final class FixtureTest {
    private static final String OWNER = "0123456789abcdef0123456789abcdef";

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    private static void refused(Path db, String run, String seed, String previous) throws Exception {
        byte[] before = Files.readAllBytes(db);
        try {
            FixtureFiles.exchange(db, run, seed, previous);
            throw new AssertionError("Expected refusal");
        } catch (IllegalStateException | IllegalArgumentException expected) {
            check(Arrays.equals(before, Files.readAllBytes(db)));
        }
    }

    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory(Paths.get(args[0]), "probe-");
        Path db = dir.resolve("notes.sqlite");
        byte[] source = Files.readAllBytes(Paths.get(args[1]));
        String seed = FixtureFiles.encode(source);
        Path unrelated = dir.resolve("other.sqlite");
        Files.write(unrelated, source);
        refused(unrelated, OWNER, seed, null);
        refused(unrelated, OWNER, null, null);
        String sha = FixtureFiles.exchange(db, OWNER, seed, null);
        check(Arrays.equals(source, Files.readAllBytes(db)));
        check(sha.equals(Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(source))));
        check(seed.equals(FixtureFiles.exchange(db, OWNER, null, null)));
        refused(db, OWNER, seed, "stale");
        refused(db, OWNER, "!invalid", sha);
        refused(db, OWNER.replace('0', 'a'), null, null);
        for (String suffix : new String[]{"-wal", "-shm", "-journal"}) {
            Path pending = dir.resolve("notes.sqlite" + suffix);
            Files.createFile(pending);
            refused(db, OWNER, seed, sha);
            refused(db, OWNER, null, null);
            Files.delete(pending);
        }
        check(sha.equals(FixtureFiles.exchange(db, OWNER, seed, sha)));
        try (java.util.stream.Stream<Path> files = Files.list(dir)) {
            Path retained = files.filter(p -> p.getFileName().toString().startsWith("retained-"))
                    .findFirst().get();
            check(Arrays.equals(source, Files.readAllBytes(retained)));
        }
        System.out.println("Verified isolated fixture handoff, retained copy and refusal cases");
    }
}
