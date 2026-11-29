package com.alagou.alert.service;

import com.alagou.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PhotoStorageEdgeCasesTest {

    @TempDir
    Path tempDir;

    private static byte[] encode(BufferedImage image, String format) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, format, out);
        return out.toByteArray();
    }

    @Test
    void nothingToStoreReturnsAnEmptyList() throws IOException {
        PhotoStorageService service = new PhotoStorageService(tempDir.toString());
        List<MultipartFile> withBlanks = new ArrayList<>();
        withBlanks.add(null);
        withBlanks.add(new MockMultipartFile("photos", new byte[0]));

        assertThat(service.store(null)).isEmpty();
        assertThat(service.store(List.of())).isEmpty();
        assertThat(service.store(withBlanks)).isEmpty();
    }

    @Test
    void transparentImagesAreKeptAsPng() throws IOException {
        PhotoStorageService service = new PhotoStorageService(tempDir.toString());
        byte[] png = encode(new BufferedImage(4, 4, BufferedImage.TYPE_INT_ARGB), "png");

        List<String> stored = service.store(List.of(new MockMultipartFile("photos", "a.png", "image/png", png)));

        assertThat(stored).singleElement().asString().endsWith(".png");
    }

    @Test
    void grayscaleImagesAreConvertedToRgbJpeg() throws IOException {
        PhotoStorageService service = new PhotoStorageService(tempDir.toString());
        byte[] gray = encode(new BufferedImage(4, 4, BufferedImage.TYPE_BYTE_GRAY), "png");

        List<String> stored = service.store(List.of(new MockMultipartFile("photos", "g.png", "image/png", gray)));

        assertThat(stored).singleElement().asString().endsWith(".jpg");
        assertThat(ImageIO.read(tempDir.resolve(stored.get(0)).toFile())).isNotNull();
    }

    @Test
    void unsupportedImageFormatsAreRejected() throws IOException {
        PhotoStorageService service = new PhotoStorageService(tempDir.toString());
        byte[] gif = encode(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), "gif");

        assertThatThrownBy(() -> service.store(List.of(new MockMultipartFile("photos", "a.gif", "image/gif", gif))))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessage("Formato de imagem não suportado");
    }

    @Test
    void truncatedImagesAreRejected() throws IOException {
        PhotoStorageService service = new PhotoStorageService(tempDir.toString());
        byte[] png = encode(new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB), "png");
        byte[] truncated = Arrays.copyOf(png, 40);

        assertThatThrownBy(() -> service.store(List.of(new MockMultipartFile("photos", "a.png", "image/png", truncated))))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessage("Arquivo de imagem inválido");
    }

    @Test
    void unreadableUploadsAreRejected() throws IOException {
        PhotoStorageService service = new PhotoStorageService(tempDir.toString());
        MultipartFile broken = mock(MultipartFile.class);
        when(broken.isEmpty()).thenReturn(false);
        when(broken.getInputStream()).thenThrow(new IOException("disk"));

        assertThatThrownBy(() -> service.store(List.of(broken)))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessage("Arquivo de imagem inválido");
    }

    @Test
    void writeFailuresAreReported() throws IOException {
        Path uploadDir = tempDir.resolve("uploads");
        PhotoStorageService service = new PhotoStorageService(uploadDir.toString());
        java.nio.file.Files.delete(uploadDir);
        java.nio.file.Files.writeString(uploadDir, "not a directory");
        byte[] png = encode(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), "png");

        assertThatThrownBy(() -> service.store(List.of(new MockMultipartFile("photos", "a.png", "image/png", png))))
                .isInstanceOf(RuntimeException.class);
    }
}
