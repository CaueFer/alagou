package com.alagou.security;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ClientIpResolverTest {

    private static MockHttpServletRequest request(String remoteAddr, String forwardedFor) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr(remoteAddr);
        if (forwardedFor != null) {
            request.addHeader("X-Forwarded-For", forwardedFor);
        }
        return request;
    }

    @Test
    void blankEntriesAreIgnoredAndUntrustedPeersAreReturnedAsIs() {
        ClientIpResolver resolver = new ClientIpResolver(List.of(" ", ""));

        assertThat(resolver.resolve(request("1.2.3.4", "9.9.9.9"))).isEqualTo("1.2.3.4");
    }

    @Test
    void trustedProxiesUseTheFirstForwardedHopWhenPresent() {
        ClientIpResolver resolver = new ClientIpResolver(List.of(" 10.0.0.1 "));

        assertThat(resolver.resolve(request("10.0.0.1", " 7.7.7.7 , 10.0.0.1"))).isEqualTo("7.7.7.7");
        assertThat(resolver.resolve(request("10.0.0.1", null))).isEqualTo("10.0.0.1");
        assertThat(resolver.resolve(request("10.0.0.1", "  "))).isEqualTo("10.0.0.1");
        assertThat(resolver.resolve(request("10.0.0.2", "7.7.7.7"))).isEqualTo("10.0.0.2");
    }

    @Test
    void missingRemoteAddressIsReturnedAsNull() {
        ClientIpResolver resolver = new ClientIpResolver(List.of("10.0.0.0/8"));
        MockHttpServletRequest request = request("x", "7.7.7.7");
        request.setRemoteAddr(null);

        assertThat(resolver.resolve(request)).isNull();
    }

    @ParameterizedTest
    @CsvSource({
            "10.0.0.0/8,10.200.1.1,true",
            "10.0.0.0/8,11.0.0.1,false",
            "192.168.1.0/20,192.168.15.255,true",
            "192.168.1.0/20,192.168.16.1,false",
            "192.168.1.0/20,192.169.0.1,false",
            "172.16.0.0/12,172.31.255.1,true",
            "0.0.0.0/0,8.8.8.8,true",
            "1.2.3.4,1.2.3.4,true",
            "1.2.3.4,1.2.3.5,false",
            "10.0.0.0/40,10.0.0.1,false",
            "10.0.0.0/8,::1,false",
            "::1/128,::1,true",
            "10.0.0.0/8,nonexistent.invalid,false"
    })
    void cidrRangesMatchAddresses(String cidr, String address, boolean expected) {
        assertThat(ClientIpResolver.CidrRange.parse(cidr).contains(address)).isEqualTo(expected);
    }

    @Test
    void invalidProxyEntriesFailFast() {
        assertThatThrownBy(() -> new ClientIpResolver(List.of("nonexistent.invalid/8")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Invalid trusted proxy CIDR");
    }
}
